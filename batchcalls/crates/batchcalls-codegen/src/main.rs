//! batchcalls-gen CLI: `batchcalls-gen <schema.toml> --rust OUT --js OUT
//! --solidity OUT [--check]`. With --check, existing files must match the
//! generated output byte-for-byte (drift test; exit 1 on drift).

use std::process::ExitCode;

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().collect();
    if args.len() < 2 {
        eprintln!("usage: batchcalls-gen <schema.toml> [--rust OUT] [--js OUT] [--solidity OUT] [--check]");
        eprintln!("       batchcalls-gen --dispatch <spec.json> [--out DIR] [--check]");
        return ExitCode::from(2);
    }
    if args.len() >= 3 && args[1] == "--dispatch" {
        let spec = match std::fs::read_to_string(&args[2]) {
            Ok(s) => s,
            Err(e) => { eprintln!("read {}: {e}", args[2]); return ExitCode::FAILURE; }
        };
        let services = match batchcalls_codegen::dispatch::generate_dispatch(&spec) {
            Ok(s) => s,
            Err(e) => { eprintln!("dispatch: {e}"); return ExitCode::FAILURE; }
        };
        let check = args.iter().any(|a| a == "--check");
        let out_dir = args.iter().position(|a| a == "--out").and_then(|i| args.get(i + 1)).cloned();
        let mut failed = false;
        for (name, ts) in services {
            let path = format!("{}/{name}.ts", out_dir.as_deref().unwrap_or("."));
            if check {
                match std::fs::read_to_string(&path) {
                    Ok(existing) if existing == ts => {}
                    Ok(_) => { eprintln!("DRIFT: {path} — regenerate"); failed = true; }
                    Err(e) => { eprintln!("read {path}: {e}"); failed = true; }
                }
            } else {
                std::fs::write(&path, &ts).unwrap();
                println!("generated {path}");
            }
        }
        return if check && failed { ExitCode::FAILURE } else { ExitCode::SUCCESS };
    }
    let schema_path = &args[1];
    let check = args.iter().any(|a| a == "--check");
    let out_for = |flag: &str| -> Option<String> {
        args.iter()
            .position(|a| a == flag)
            .and_then(|i| args.get(i + 1))
            .cloned()
    };
    let schema = match std::fs::read_to_string(schema_path) {
        Ok(s) => s,
        Err(e) => {
            eprintln!("read {schema_path}: {e}");
            return ExitCode::FAILURE;
        }
    };
    let outputs = match batchcalls_codegen::generate(&schema) {
        Ok(o) => o,
        Err(e) => {
            eprintln!("generate: {e:#}");
            return ExitCode::FAILURE;
        }
    };
    let mut failed = false;
    for (flag, content) in [
        ("--rust", &outputs.rust),
        ("--js", &outputs.js),
        ("--solidity", &outputs.solidity),
    ] {
        let Some(path) = out_for(flag) else { continue };
        if check {
            match std::fs::read_to_string(&path) {
                Ok(existing) if &existing == content => {}
                Ok(_) => {
                    eprintln!("DRIFT: {path} — regenerate with batchcalls-gen");
                    failed = true;
                }
                Err(e) => {
                    eprintln!("read {path}: {e}");
                    failed = true;
                }
            }
        } else if let Err(e) = std::fs::write(&path, content) {
            eprintln!("write {path}: {e}");
            failed = true;
        }
    }
    if failed {
        ExitCode::FAILURE
    } else {
        ExitCode::SUCCESS
    }
}
