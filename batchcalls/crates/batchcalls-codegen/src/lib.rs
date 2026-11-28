//! batchcalls-codegen: one `batchops.toml` schema -> Rust core module, JS
//! client, and Solidity executor, all byte-agreeing by construction.

pub mod dispatch;
pub mod emit_js;
pub mod emit_rust;
pub mod emit_solidity;
pub mod model;
pub mod schema;

pub use model::{build_model, Model};
pub use schema::Schema;

use anyhow::Result;

/// The generated outputs for one schema.
pub struct Outputs {
    pub rust: String,
    pub js: String,
    pub solidity: String,
}

pub fn generate(schema_toml: &str) -> Result<Outputs> {
    let schema: Schema = toml::from_str(schema_toml)?;
    let model = build_model(&schema)?;
    Ok(Outputs {
        rust: emit_rust::emit(&model),
        js: emit_js::emit(&model),
        solidity: emit_solidity::emit(&model),
    })
}
