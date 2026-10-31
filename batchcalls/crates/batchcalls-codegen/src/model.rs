//! The validated model: operand types, canonical signatures, stable
//! discriminants, and the prefix-hoist plan.

use anyhow::{bail, Context, Result};

use crate::schema::{DiscriminantSpec, Hoist, Schema};

/// A parsed operand type.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Ty {
    Address,
    Bool,
    /// uintN — N in bits, a multiple of 8, 8..=256.
    Uint(u16),
    /// bytesN — 1..=32.
    BytesN(u8),
    /// `bytes` / `string` — u16be length-prefixed on the wire.
    Dynamic,
    /// T[] where T is fixed-size — u16be count + packed elements.
    Array(Box<Ty>),
}

impl Ty {
    pub fn parse(s: &str) -> Result<Ty> {
        if let Some(elem) = s.strip_suffix("[]") {
            let elem = Ty::parse(elem)?;
            if elem.fixed_size().is_none() {
                bail!("array element type must be fixed-size, got {s}");
            }
            return Ok(Ty::Array(Box::new(elem)));
        }
        match s {
            "address" => return Ok(Ty::Address),
            "bool" => return Ok(Ty::Bool),
            "bytes" | "string" => return Ok(Ty::Dynamic),
            _ => {}
        }
        if let Some(n) = s.strip_prefix("uint") {
            let bits: u16 = n.parse().context("bad uint width")?;
            if bits == 0 || bits > 256 || bits % 8 != 0 {
                bail!("bad uint width {bits}");
            }
            return Ok(Ty::Uint(bits));
        }
        if let Some(n) = s.strip_prefix("bytes") {
            let w: u8 = n.parse().context("bad bytesN width")?;
            if w == 0 || w > 32 {
                bail!("bad bytesN width {w}");
            }
            return Ok(Ty::BytesN(w));
        }
        bail!("unknown operand type {s:?}")
    }

    /// The canonical Solidity type string (used in the discriminant
    /// signature and generated code).
    pub fn canonical(&self) -> String {
        match self {
            Ty::Address => "address".into(),
            Ty::Bool => "bool".into(),
            Ty::Uint(n) => format!("uint{n}"),
            Ty::BytesN(n) => format!("bytes{n}"),
            Ty::Dynamic => "bytes".into(), // strings share the wire form
            Ty::Array(elem) => format!("{}[]", elem.canonical()),
        }
    }

    /// Packed wire size for fixed-size types; None for dynamic.
    pub fn fixed_size(&self) -> Option<usize> {
        match self {
            Ty::Address => Some(20),
            Ty::Bool => Some(1),
            Ty::Uint(n) => Some((n / 8) as usize),
            Ty::BytesN(n) => Some(*n as usize),
            Ty::Dynamic | Ty::Array(_) => None,
        }
    }
}

/// A validated method with its resolved discriminant.
#[derive(Clone, Debug)]
pub struct MethodModel {
    pub name: String,
    pub canonical_sig: String,
    pub discriminant: u8,
    pub operands: Vec<OperandModel>,
    pub handler: crate::schema::HandlerKind,
    pub snippet: Option<String>,
    pub guard: Option<String>,
    pub guard_steel_skippable: bool,
}

#[derive(Clone, Debug)]
pub struct OperandModel {
    pub name: String,
    pub ty: Ty,
    pub hoisted: bool,
    /// When hoisted: which prefix section (index into `Model::prefixes`).
    pub prefix_section: Option<usize>,
}

/// A prefix section: one hoisted operand kind, fixed-size entries.
#[derive(Clone, Debug)]
pub struct PrefixModel {
    pub name: String,
    pub ty: Ty,
}

#[derive(Clone, Debug)]
pub struct Model {
    pub contract: String,
    pub continue_mode: bool,
    pub steel_suffix: bool,
    pub proof_verify: bool,
    pub auth_batch: bool,
    pub auth_import: String,
    pub methods: Vec<MethodModel>,
    pub prefixes: Vec<PrefixModel>,
}

pub fn build_model(schema: &Schema) -> Result<Model> {
    if schema.methods.is_empty() {
        bail!("schema declares no methods");
    }
    if schema.methods.len() > 256 {
        bail!("over 256 methods — split the contract (PLAN OQ-1)");
    }
    for g in &schema.batch.guards {
        if g != "steelSuffix" && g != "proofVerify" {
            bail!("unknown batch guard {g:?} (known: steelSuffix, proofVerify)");
        }
    }

    // Validate operands; plan prefix sections in first-appearance order.
    let mut prefixes: Vec<PrefixModel> = Vec::new();
    let mut methods: Vec<MethodModel> = Vec::new();
    for m in &schema.methods {
        let mut operands = Vec::new();
        for o in &m.operands {
            let ty = Ty::parse(&o.ty).with_context(|| format!("{}.{}", m.name, o.name))?;
            let hoisted = o.hoist == Hoist::Always;
            let mut section = None;
            if hoisted {
                if ty == Ty::Bool {
                    bail!("{}.{}: hoisting bool operands is not supported", m.name, o.name);
                }
                if ty.fixed_size().is_none() {
                    bail!(
                        "{}.{}: only fixed-size operands can be hoisted",
                        m.name,
                        o.name
                    );
                }
                section = Some(match prefixes.iter().position(|p| p.name == o.name && p.ty == ty) {
                    Some(i) => i,
                    None => {
                        prefixes.push(PrefixModel { name: o.name.clone(), ty: ty.clone() });
                        prefixes.len() - 1
                    }
                });
            }
            operands.push(OperandModel {
                name: o.name.clone(),
                ty,
                hoisted,
                prefix_section: section,
            });
        }
        let types = operands
            .iter()
            .map(|o| o.ty.canonical())
            .collect::<Vec<_>>()
            .join(",");
        methods.push(MethodModel {
            name: m.name.clone(),
            canonical_sig: format!("{}.{}({})", schema.contract.name, m.name, types),
            discriminant: 0, // resolved below
            operands,
            handler: m.handler,
            snippet: m.snippet.clone(),
            guard: m.guard.clone(),
            guard_steel_skippable: m.guard_steel_skippable,
        });
    }

    // Stable discriminants.
    let sigs: Vec<&str> = methods.iter().map(|m| m.canonical_sig.as_str()).collect();
    let mut pins = Vec::new();
    for m in &schema.methods {
        if let DiscriminantSpec::Pinned(d) = m.discriminant {
            let model = methods.iter().find(|mm| mm.name == m.name).unwrap();
            pins.push((model.canonical_sig.as_str(), d));
        }
    }
    let discs = batchcalls_core::resolve_discriminants(&sigs, &pins)
        .map_err(|e| anyhow::anyhow!("discriminant resolution: {e:?}"))?;
    for (m, d) in methods.iter_mut().zip(discs) {
        m.discriminant = d;
    }

    Ok(Model {
        contract: schema.contract.name.clone(),
        continue_mode: schema.batch.continue_mode,
        steel_suffix: schema.batch.guards.iter().any(|g| g == "steelSuffix"),
        proof_verify: schema.batch.guards.iter().any(|g| g == "proofVerify"),
        auth_batch: schema.auth.batch,
        auth_import: schema.auth.auth_import.clone(),
        methods,
        prefixes,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::schema::Schema;

    fn parse(t: &str) -> Model {
        let schema: Schema = toml::from_str(t).unwrap();
        build_model(&schema).unwrap()
    }

    #[test]
    fn builds_and_resolves_stable_discriminants() {
        let model = parse(
            r#"
[contract]
name = "Router"

[[method]]
name = "transferMany"
handler = "hook"
operands = [
  { name = "token", type = "address", hoist = "always" },
  { name = "to", type = "address" },
  { name = "amount", type = "uint256" },
]

[[method]]
name = "note"
handler = "hook"
operands = [{ name = "data", type = "bytes" }]
"#,
        );
        assert_eq!(model.methods.len(), 2);
        assert_eq!(model.prefixes.len(), 1);
        assert_eq!(model.prefixes[0].ty, Ty::Address);
        assert_eq!(
            model.methods[0].canonical_sig,
            "Router.transferMany(address,address,uint256)"
        );
        assert_ne!(model.methods[0].discriminant, model.methods[1].discriminant);
        // Stability: same schema → same discriminants.
        let m2 = parse(
            r#"
[contract]
name = "Router"

[[method]]
name = "note"
handler = "hook"
operands = [{ name = "data", type = "bytes" }]

[[method]]
name = "transferMany"
handler = "hook"
operands = [
  { name = "token", type = "address", hoist = "always" },
  { name = "to", type = "address" },
  { name = "amount", type = "uint256" },
]
"#,
        );
        let d = |m: &Model, n: &str| m.methods.iter().find(|x| x.name == n).unwrap().discriminant;
        assert_eq!(d(&model, "transferMany"), d(&m2, "transferMany"));
        assert_eq!(d(&model, "note"), d(&m2, "note"));
    }

    #[test]
    fn rejects_dynamic_hoist_and_dynamic_arrays() {
        let schema: Schema = toml::from_str(
            r#"
[contract]
name = "R"
[[method]]
name = "x"
handler = "hook"
operands = [{ name = "d", type = "bytes", hoist = "always" }]
"#,
        )
        .unwrap();
        assert!(build_model(&schema).is_err());
        assert!(Ty::parse("bytes[]").is_err());
        assert!(Ty::parse("uint64[]").is_ok());
        assert!(Ty::parse("uint7").is_err());
    }
}
