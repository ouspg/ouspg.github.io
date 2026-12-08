//! A character-level language model small enough to train in a browser. It reads the last
//! `CONTEXT` characters, each as a learned vector of `EMBED` numbers, through one hidden layer
//! and predicts the next character.

/// Characters the model reads before predicting the next one.
const CONTEXT: usize = 32;
/// Numbers that represent one character.
const EMBED: usize = 16;
const INPUT: usize = CONTEXT * EMBED;
const HIDDEN: usize = 128;
/// Printable ASCII and the newline. Other bytes read as spaces.
const SYMBOLS: usize = 96;
const NEWLINE: u8 = 95;
/// Characters predicted in one training step.
const BATCH: usize = 64;
/// Examples that pass through a layer together, so that its weights are read from cache.
const TILE: usize = 16;
/// Private training limits each example's gradient to this length and adds noise of
/// `NOISE` times that length to their sum, as in differentially private training.
const CLIP: f32 = 1.0;
const NOISE: f32 = 1.0;

const _: () = assert!(HIDDEN % 8 == 0 && SYMBOLS % 8 == 0, "dot() works in groups of 8");

/// The symbol of a byte of text.
pub fn symbol(byte: u8) -> u8 {
    match byte {
        b' '..=b'~' => byte - b' ',
        b'\n' => NEWLINE,
        _ => 0,
    }
}

fn byte(symbol: u8) -> u8 {
    if symbol == NEWLINE { b'\n' } else { symbol + b' ' }
}

pub struct Rng(u64);

impl Rng {
    pub fn new(seed: u64) -> Self {
        Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1)
    }
    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x
    }
    fn unit(&mut self) -> f32 {
        (self.next() >> 40) as f32 / 16_777_216.0
    }
    fn below(&mut self, n: usize) -> usize {
        (self.next() % n as u64) as usize
    }
    /// Two independent samples of the standard normal distribution.
    fn normals(&mut self) -> (f32, f32) {
        let radius = (-2.0 * self.unit().max(1e-7).ln()).sqrt();
        let (sin, cos) = (std::f32::consts::TAU * self.unit()).sin_cos();
        (radius * cos, radius * sin)
    }
}

/// Weights with their gradient and the running averages of Adam.
struct Param {
    w: Vec<f32>,
    g: Vec<f32>,
    m: Vec<f32>,
    v: Vec<f32>,
}

impl Param {
    fn new(n: usize, scale: f32, rng: &mut Rng) -> Self {
        let mut w = Vec::with_capacity(n);
        while w.len() < n {
            let (a, b) = rng.normals();
            w.push(a * scale);
            w.push(b * scale);
        }
        w.truncate(n);
        Param { w, g: vec![0.0; n], m: vec![0.0; n], v: vec![0.0; n] }
    }
    fn adam(&mut self, step: i32, rate: f32) {
        let (b1, b2) = (0.9f32, 0.999f32);
        let c1 = 1.0 - b1.powi(step);
        let c2 = 1.0 - b2.powi(step);
        for (((w, g), m), v) in self.w.iter_mut().zip(&mut self.g).zip(&mut self.m).zip(&mut self.v) {
            *m = b1 * *m + (1.0 - b1) * *g;
            *v = b2 * *v + (1.0 - b2) * *g * *g;
            *w -= rate * (*m / c1) / ((*v / c2).sqrt() + 1e-8);
            *g = 0.0;
        }
    }
}

#[inline(always)]
fn axpy(y: &mut [f32], a: f32, x: &[f32]) {
    for (y, x) in y.iter_mut().zip(x) {
        *y += a * x;
    }
}

#[inline(always)]
fn dot(a: &[f32], b: &[f32]) -> f32 {
    let mut sum = [0.0f32; 8];
    for (a, b) in a.chunks_exact(8).zip(b.chunks_exact(8)) {
        for k in 0..8 {
            sum[k] += a[k] * b[k];
        }
    }
    sum.iter().sum()
}

fn squares(values: &[f32]) -> f32 {
    values.iter().map(|v| v * v).sum()
}

fn tiles(n: usize) -> impl Iterator<Item = std::ops::Range<usize>> {
    (0..n).step_by(TILE).map(move |start| start..(start + TILE).min(n))
}

pub struct Model {
    emb: Param,
    w1: Param,
    b1: Param,
    w2: Param,
    b2: Param,
    steps: i32,
    rng: Rng,
    /// The examples of a batch: what each one reads, and the symbol it should predict.
    context: Vec<u8>,
    target: Vec<u8>,
    /// Activations of the batch and their gradients.
    x: Vec<f32>,
    h: Vec<f32>,
    z: Vec<f32>,
    dh: Vec<f32>,
    dx: Vec<f32>,
    weight: Vec<f32>,
}

impl Model {
    pub fn new(seed: u64) -> Self {
        let mut rng = Rng::new(seed);
        Model {
            emb: Param::new(SYMBOLS * EMBED, 0.3, &mut rng),
            w1: Param::new(INPUT * HIDDEN, (2.0 / INPUT as f32).sqrt(), &mut rng),
            b1: Param::new(HIDDEN, 0.0, &mut rng),
            w2: Param::new(HIDDEN * SYMBOLS, 0.5 / (HIDDEN as f32).sqrt(), &mut rng),
            b2: Param::new(SYMBOLS, 0.0, &mut rng),
            steps: 0,
            rng: Rng::new(seed ^ 0xABCD),
            context: Vec::new(),
            target: Vec::new(),
            x: Vec::new(),
            h: Vec::new(),
            z: Vec::new(),
            dh: Vec::new(),
            dx: Vec::new(),
            weight: Vec::new(),
        }
    }

    pub fn parameters(&self) -> usize {
        [&self.emb, &self.w1, &self.b1, &self.w2, &self.b2].iter().map(|p| p.w.len()).sum()
    }

    /// Example `r` reads the last characters of `text` and then `digits`, with newlines before the start.
    fn read(&mut self, r: usize, text: &[u8], digits: &[u8]) {
        let row = &mut self.context[r * CONTEXT..][..CONTEXT];
        let mut sequence = text.iter().chain(digits).rev();
        for slot in row.iter_mut().rev() {
            *slot = sequence.next().copied().unwrap_or(NEWLINE);
        }
    }

    /// Logits of the next symbol for the first `n` examples, in `z`.
    fn forward(&mut self, n: usize) {
        self.x.resize(n * INPUT, 0.0);
        self.h.resize(n * HIDDEN, 0.0);
        self.z.resize(n * SYMBOLS, 0.0);
        for r in 0..n {
            for c in 0..CONTEXT {
                let s = self.context[r * CONTEXT + c] as usize;
                self.x[r * INPUT + c * EMBED..][..EMBED].copy_from_slice(&self.emb.w[s * EMBED..][..EMBED]);
            }
            self.h[r * HIDDEN..][..HIDDEN].copy_from_slice(&self.b1.w);
            self.z[r * SYMBOLS..][..SYMBOLS].copy_from_slice(&self.b2.w);
        }
        for tile in tiles(n) {
            for i in 0..INPUT {
                let w = &self.w1.w[i * HIDDEN..][..HIDDEN];
                for r in tile.clone() {
                    axpy(&mut self.h[r * HIDDEN..][..HIDDEN], self.x[r * INPUT + i], w);
                }
            }
            for r in tile.clone() {
                for v in &mut self.h[r * HIDDEN..][..HIDDEN] {
                    *v = v.max(0.0);
                }
            }
            for j in 0..HIDDEN {
                let w = &self.w2.w[j * SYMBOLS..][..SYMBOLS];
                for r in tile.clone() {
                    let a = self.h[r * HIDDEN + j];
                    if a > 0.0 {
                        axpy(&mut self.z[r * SYMBOLS..][..SYMBOLS], a, w);
                    }
                }
            }
        }
    }

    /// Turns the logits of example `r` into log-probabilities.
    fn log_softmax(&mut self, r: usize) -> &[f32] {
        let z = &mut self.z[r * SYMBOLS..][..SYMBOLS];
        let max = z.iter().fold(f32::MIN, |a, &b| a.max(b));
        let total = z.iter().map(|v| (v - max).exp()).sum::<f32>().ln() + max;
        for v in z.iter_mut() {
            *v -= total;
        }
        z
    }

    /// One step of Adam with learning rate `rate` on `BATCH` random positions of `text`, a sequence of symbols.
    /// Returns the mean loss in nats.
    pub fn train(&mut self, text: &[u8], private: bool, rate: f32) -> f32 {
        if text.is_empty() {
            return 0.0;
        }
        let n = BATCH;
        self.context.resize(n * CONTEXT, 0);
        self.target.resize(n, 0);
        for r in 0..n {
            let p = self.rng.below(text.len());
            self.read(r, &text[..p], &[]);
            self.target[r] = text[p];
        }
        self.forward(n);

        // Softmax and cross-entropy. z becomes the gradient of each example's loss.
        let mut loss = 0.0;
        for r in 0..n {
            let t = self.target[r] as usize;
            loss -= self.log_softmax(r)[t];
            let z = &mut self.z[r * SYMBOLS..][..SYMBOLS];
            for v in z.iter_mut() {
                *v = v.exp();
            }
            z[t] -= 1.0;
        }
        self.dh.resize(n * HIDDEN, 0.0);
        self.dx.resize(n * INPUT, 0.0);
        for tile in tiles(n) {
            for j in 0..HIDDEN {
                let w = &self.w2.w[j * SYMBOLS..][..SYMBOLS];
                for r in tile.clone() {
                    self.dh[r * HIDDEN + j] = if self.h[r * HIDDEN + j] > 0.0 { dot(&self.z[r * SYMBOLS..][..SYMBOLS], w) } else { 0.0 };
                }
            }
            for i in 0..INPUT {
                let w = &self.w1.w[i * HIDDEN..][..HIDDEN];
                for r in tile.clone() {
                    self.dx[r * INPUT + i] = dot(&self.dh[r * HIDDEN..][..HIDDEN], w);
                }
            }
        }

        // Each example counts 1/n, or under private training, as much as keeps its gradient within CLIP.
        self.weight.clear();
        self.weight.resize(n, 1.0 / n as f32);
        if private {
            let mut emb = vec![0.0f32; SYMBOLS * EMBED];
            for r in 0..n {
                // The weight gradients are outer products, so their lengths follow from the vectors.
                let z2 = squares(&self.z[r * SYMBOLS..][..SYMBOLS]);
                let h2 = squares(&self.h[r * HIDDEN..][..HIDDEN]);
                let dh2 = squares(&self.dh[r * HIDDEN..][..HIDDEN]);
                let x2 = squares(&self.x[r * INPUT..][..INPUT]);
                // A character read twice adds up in its embedding's gradient.
                emb.fill(0.0);
                for c in 0..CONTEXT {
                    let s = self.context[r * CONTEXT + c] as usize;
                    axpy(&mut emb[s * EMBED..][..EMBED], 1.0, &self.dx[r * INPUT + c * EMBED..][..EMBED]);
                }
                let length = (z2 * (h2 + 1.0) + dh2 * (x2 + 1.0) + squares(&emb)).sqrt();
                self.weight[r] = (CLIP / length).min(1.0);
            }
        }

        for r in 0..n {
            let w = self.weight[r];
            axpy(&mut self.b2.g, w, &self.z[r * SYMBOLS..][..SYMBOLS]);
            axpy(&mut self.b1.g, w, &self.dh[r * HIDDEN..][..HIDDEN]);
            for c in 0..CONTEXT {
                let s = self.context[r * CONTEXT + c] as usize;
                axpy(&mut self.emb.g[s * EMBED..][..EMBED], w, &self.dx[r * INPUT + c * EMBED..][..EMBED]);
            }
        }
        for tile in tiles(n) {
            for j in 0..HIDDEN {
                let g = &mut self.w2.g[j * SYMBOLS..][..SYMBOLS];
                for r in tile.clone() {
                    let a = self.weight[r] * self.h[r * HIDDEN + j];
                    if a != 0.0 {
                        axpy(g, a, &self.z[r * SYMBOLS..][..SYMBOLS]);
                    }
                }
            }
            for i in 0..INPUT {
                let g = &mut self.w1.g[i * HIDDEN..][..HIDDEN];
                for r in tile.clone() {
                    axpy(g, self.weight[r] * self.x[r * INPUT + i], &self.dh[r * HIDDEN..][..HIDDEN]);
                }
            }
        }
        if private {
            let scale = 1.0 / n as f32;
            for p in [&mut self.emb, &mut self.w1, &mut self.b1, &mut self.w2, &mut self.b2] {
                for pair in p.g.chunks_mut(2) {
                    let (a, b) = self.rng.normals();
                    for (g, noise) in pair.iter_mut().zip([a, b]) {
                        *g = (*g + noise * NOISE * CLIP) * scale;
                    }
                }
            }
        }
        self.steps += 1;
        for p in [&mut self.emb, &mut self.w1, &mut self.b1, &mut self.w2, &mut self.b2] {
            p.adam(self.steps, rate);
        }
        loss / n as f32
    }

    /// The log-probability of each four-digit code, 0000 to 9999, following `prompt`.
    pub fn codes(&mut self, prompt: &[u8], out: &mut [f32]) {
        let digit = |d: usize| symbol(b'0' + d as u8);
        // One level of the digit tree at a time: the prompt, then every first digit, and so on.
        let mut prefixes: Vec<Vec<u8>> = vec![Vec::new()];
        let mut scores = vec![0.0f32];
        for _ in 0..4 {
            let n = prefixes.len();
            self.context.resize(n * CONTEXT, 0);
            for (r, digits) in prefixes.iter().enumerate() {
                self.read(r, prompt, digits);
            }
            self.forward(n);
            let mut next = Vec::with_capacity(n * 10);
            let mut next_scores = Vec::with_capacity(n * 10);
            for r in 0..n {
                let probabilities = self.log_softmax(r);
                for d in 0..10 {
                    next_scores.push(scores[r] + probabilities[digit(d) as usize]);
                }
                for d in 0..10 {
                    let mut digits = prefixes[r].clone();
                    digits.push(digit(d));
                    next.push(digits);
                }
            }
            prefixes = next;
            scores = next_scores;
        }
        out.copy_from_slice(&scores);
    }

    /// The most likely continuation of `prompt`, up to `max` bytes or the end of the line.
    pub fn write(&mut self, prompt: &[u8], max: usize) -> Vec<u8> {
        let mut text = prompt.to_vec();
        let mut written = Vec::new();
        self.context.resize(CONTEXT, 0);
        while written.len() < max {
            self.read(0, &text, &[]);
            self.forward(1);
            let z = &self.z[..SYMBOLS];
            let best = (0..SYMBOLS).fold(0, |best, s| if z[s] > z[best] { s } else { best }) as u8;
            if best == NEWLINE {
                break;
            }
            written.push(byte(best));
            text.push(best);
        }
        written
    }
}
