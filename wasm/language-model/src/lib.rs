//! The small language model of the AI demonstration on the Research page. JavaScript writes
//! text to the buffer that `input` returns and then calls the other functions, which read it.

mod model;

use model::{Model, symbol};
use std::cell::RefCell;

struct Demo {
    model: Model,
    /// The training text as symbols.
    text: Vec<u8>,
    codes: Vec<f32>,
    written: Vec<u8>,
}

thread_local! {
    static INPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static DEMO: RefCell<Option<Demo>> = const { RefCell::new(None) };
}

fn input_symbols() -> Vec<u8> {
    INPUT.with(|input| input.borrow().iter().map(|&b| symbol(b)).collect())
}

/// Room for `n` bytes of text, which the next call reads.
#[unsafe(no_mangle)]
pub extern "C" fn input(n: usize) -> *mut u8 {
    INPUT.with(|input| {
        let mut input = input.borrow_mut();
        input.clear();
        input.resize(n, 0);
        input.as_mut_ptr()
    })
}

/// A new model with random weights from `seed` that trains on the text in the input. Returns its number of parameters.
#[unsafe(no_mangle)]
pub extern "C" fn create(seed: u32) -> usize {
    let model = Model::new(u64::from(seed));
    let parameters = model.parameters();
    let text = input_symbols();
    DEMO.with(|demo| *demo.borrow_mut() = Some(Demo { model, text, codes: vec![0.0; 10_000], written: Vec::new() }));
    parameters
}

/// From now on the model trains on the text in the input.
#[unsafe(no_mangle)]
pub extern "C" fn retext() {
    let text = input_symbols();
    DEMO.with(|demo| {
        if let Some(demo) = demo.borrow_mut().as_mut() {
            demo.text = text;
        }
    });
}

/// Trains for `steps` steps with learning rate `rate`, privately if `private` is not 0. Returns the mean loss of the last step.
#[unsafe(no_mangle)]
pub extern "C" fn train(steps: u32, private: u32, rate: f32) -> f32 {
    DEMO.with(|demo| {
        let mut demo = demo.borrow_mut();
        let Some(demo) = demo.as_mut() else { return 0.0 };
        let mut loss = 0.0;
        for _ in 0..steps {
            loss = demo.model.train(&demo.text, private != 0, rate);
        }
        loss
    })
}

/// The log-probabilities of the 10,000 four-digit codes after the text in the input, as 10,000 floats from the returned address.
#[unsafe(no_mangle)]
pub extern "C" fn codes() -> *const f32 {
    let prompt = input_symbols();
    DEMO.with(|demo| {
        let mut demo = demo.borrow_mut();
        let Some(demo) = demo.as_mut() else { return std::ptr::null() };
        demo.model.codes(&prompt, &mut demo.codes);
        demo.codes.as_ptr()
    })
}

/// The model's most likely continuation of the text in the input, up to `max` bytes or the end of the line.
/// Returns its length; `written` gives its address.
#[unsafe(no_mangle)]
pub extern "C" fn write(max: u32) -> usize {
    let prompt = input_symbols();
    DEMO.with(|demo| {
        let mut demo = demo.borrow_mut();
        let Some(demo) = demo.as_mut() else { return 0 };
        demo.written = demo.model.write(&prompt, max as usize);
        demo.written.len()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn written() -> *const u8 {
    DEMO.with(|demo| demo.borrow().as_ref().map_or(std::ptr::null(), |demo| demo.written.as_ptr()))
}
