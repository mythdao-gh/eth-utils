//! Schema types for `batchops.toml` — the single source of truth a consumer
//! declares its batchable methods with.

use serde::Deserialize;

#[derive(Debug, Deserialize)]
pub struct Schema {
    pub contract: Contract,
    #[serde(default)]
    pub batch: BatchOpts,
    #[serde(default)]
    pub auth: AuthOpts,
    #[serde(rename = "method")]
    pub methods: Vec<Method>,
}

#[derive(Debug, Deserialize)]
pub struct Contract {
    pub name: String,
}

#[derive(Debug, Default, Deserialize)]
pub struct AuthOpts {
    /// Emit `runBatchWithAuthorization` (the authorized twin of the batch
    /// entrypoint) over AuthCore.
    #[serde(default)]
    pub batch: bool,
    /// Import path for AuthCore (remapping or relative), e.g.
    /// "@mythdao-auth/AuthCore.sol".
    #[serde(default = "default_auth_import")]
    pub auth_import: String,
}

fn default_auth_import() -> String {
    "@mythdao-auth/AuthCore.sol".to_string()
}

#[derive(Debug, Default, Deserialize)]
pub struct BatchOpts {
    /// Also emit `_runBatchContinue` (per-op try/catch via an external
    /// self-call; hooks must not rely on msg.sender in continue mode).
    #[serde(default)]
    pub continue_mode: bool,
    /// Entrypoint-level guard machinery. Recognized: "steelSuffix" (B-4).
    #[serde(default)]
    pub guards: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct Method {
    pub name: String,
    /// "auto" (keccak-derived, stable) or an explicit u8.
    #[serde(default)]
    pub discriminant: DiscriminantSpec,
    #[serde(default)]
    pub operands: Vec<Operand>,
    /// "hook" (virtual fn the consumer overrides) or "snippet" (inline
    /// Solidity from `snippet`).
    pub handler: HandlerKind,
    /// Inline Solidity for handler = "snippet". Operand names are in scope.
    #[serde(default)]
    pub snippet: Option<String>,
    /// Optional inline guard expression; emitted as a require before the
    /// handler. Operand names are in scope.
    #[serde(default)]
    pub guard: Option<String>,
    /// When the batch is Steel-guarded, this guard is skipped (the guest
    /// proved it). B-4 wires the flag; the field is schema-visible now.
    #[serde(default)]
    pub guard_steel_skippable: bool,
}

#[derive(Debug, Default, Deserialize)]
#[serde(untagged)]
pub enum DiscriminantSpec {
    #[default]
    Auto,
    Pinned(u8),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum HandlerKind {
    Hook,
    Snippet,
}

#[derive(Debug, Deserialize)]
pub struct Operand {
    pub name: String,
    #[serde(rename = "type")]
    pub ty: String,
    /// Hoist this operand into the shared prefix (fixed-size types only):
    /// "never" (default) inlines it, "always" dedups into the prefix and
    /// wires a u8 index.
    #[serde(default)]
    pub hoist: Hoist,
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Hoist {
    #[default]
    Never,
    Always,
}
