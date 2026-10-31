//! Differential gate: the Rust inflator must be byte-identical (canonical
//! JSON) to the TypeScript inflator's golden vectors.
use flow_inflate::{canonical_json, inflate_flow, inflated_flow_message};
use serde_json::Value;

#[test]
fn rust_matches_ts_golden_vectors() {
    let raw = include_str!("../vectors/inflate-vectors.json");
    let vectors: Value = serde_json::from_str(raw).unwrap();
    for v in vectors.as_array().unwrap() {
        let name = v["name"].as_str().unwrap();
        let flow = &v["flow"];
        let inflated = inflate_flow(flow).unwrap_or_else(|e| panic!("{name}: {e}"));
        assert_eq!(
            canonical_json(&inflated),
            v["inflatedCanonical"].as_str().unwrap(),
            "{name}: inflated mismatch"
        );
        let message = inflated_flow_message(&inflated);
        assert_eq!(
            canonical_json(&message),
            v["messageCanonical"].as_str().unwrap(),
            "{name}: message mismatch"
        );
    }
}

#[test]
fn opaque_selector_fails() {
    let flow = serde_json::json!([{"kind":"call","to":"0x2222222222222222222222222222222222222222","data":{"$bytes":"0xdeadbeef00000000"}}]);
    let e = inflate_flow(&flow).unwrap_err();
    assert!(e.contains("opaque bytecode"), "{e}");
}
