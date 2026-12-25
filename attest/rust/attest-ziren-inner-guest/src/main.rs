//! A minimal inner statement for the aggregate-proof tests: commit a u64.
#![no_std]
#![no_main]

zkm_zkvm::entrypoint!(main);

pub fn main() {
    let value = zkm_zkvm::io::read::<u64>();
    zkm_zkvm::io::commit(&value);
}
