// Polysemy lexicon: overloaded technical terms with domain-specific senses and context cues.
// Used by (a) the PS 6 gate on user prompts and (b) yellow term flags on study artifacts.

export interface Sense {
  id: string;
  domain: string;
  label: string;
  cues: string[];
}

export const POLYSEMY: Record<string, Sense[]> = {
  normalization: [
    { id: "ml-batchnorm", domain: "ml", label: "ML batch / layer normalization", cues: ["batch", "layer", "activation", "neural", "network", "training", "gradient", "backprop", "deep", "mini-batch"] },
    { id: "db-normal-form", domain: "databases", label: "Database normal forms (1NF–3NF)", cues: ["database", "table", "schema", "relational", "3nf", "1nf", "2nf", "sql", "redundancy", "foreign"] },
    { id: "stats-scaling", domain: "statistics", label: "Feature scaling / z-score", cues: ["feature", "scaling", "z-score", "standardize", "min-max", "preprocessing"] },
  ],
  kernel: [
    { id: "conv-kernel", domain: "ml", label: "Convolution kernel (filter weights)", cues: ["convolution", "conv", "cnn", "filter", "image", "feature map", "stride", "weights"] },
    { id: "svm-kernel", domain: "ml", label: "SVM kernel function", cues: ["svm", "support vector", "rbf", "kernel trick", "margin"] },
    { id: "os-kernel", domain: "os", label: "Operating-system kernel", cues: ["operating system", "linux", "syscall", "process", "scheduler", "driver", "os"] },
  ],
  bias: [
    { id: "nn-bias", domain: "ml", label: "Bias term (parameter)", cues: ["weight", "neuron", "parameter", "layer", "activation", "term"] },
    { id: "stat-bias", domain: "statistics", label: "Statistical bias (bias–variance)", cues: ["variance", "estimator", "underfitting", "overfitting", "tradeoff"] },
    { id: "fair-bias", domain: "ethics", label: "Fairness / societal bias", cues: ["fairness", "demographic", "ethical", "discrimination", "dataset bias"] },
  ],
  regularization: [
    { id: "ml-reg", domain: "ml", label: "Weight penalty (L1/L2, dropout)", cues: ["l1", "l2", "dropout", "penalty", "overfitting", "weight decay"] },
    { id: "math-reg", domain: "math", label: "Regularizing ill-posed problems", cues: ["ill-posed", "inverse", "tikhonov", "solution"] },
  ],
  gradient: [
    { id: "calc-gradient", domain: "ml", label: "Derivative vector (calculus)", cues: ["derivative", "loss", "descent", "partial", "chain rule", "backprop"] },
    { id: "design-gradient", domain: "design", label: "Color gradient (visual)", cues: ["color", "css", "design", "background", "fill"] },
  ],
  transaction: [
    { id: "db-txn", domain: "databases", label: "Database transaction (ACID)", cues: ["acid", "commit", "rollback", "database", "isolation", "lock"] },
    { id: "fin-txn", domain: "finance", label: "Financial transaction", cues: ["payment", "bank", "money", "ledger", "purchase"] },
  ],
  model: [
    { id: "ml-model", domain: "ml", label: "Trained ML model", cues: ["train", "neural", "parameters", "predict", "fit"] },
    { id: "data-model", domain: "databases", label: "Data / schema model", cues: ["schema", "entity", "relationship", "er diagram", "table"] },
  ],
  cell: [
    { id: "rnn-cell", domain: "ml", label: "Recurrent (LSTM/GRU) cell", cues: ["lstm", "gru", "recurrent", "rnn", "hidden state", "gate"] },
    { id: "bio-cell", domain: "biology", label: "Biological cell", cues: ["membrane", "organism", "biology", "protein", "dna"] },
    { id: "sheet-cell", domain: "spreadsheets", label: "Spreadsheet cell", cues: ["spreadsheet", "excel", "column", "row", "formula"] },
  ],
  attention: [
    { id: "ml-attention", domain: "ml", label: "Attention mechanism (transformers)", cues: ["transformer", "query", "key", "value", "softmax", "self-attention", "head"] },
    { id: "cog-attention", domain: "psychology", label: "Cognitive attention", cues: ["focus", "cognitive", "learner", "distraction", "working memory"] },
  ],
  pipeline: [
    { id: "ml-pipeline", domain: "ml", label: "ML / data pipeline", cues: ["preprocessing", "training", "data", "etl", "features"] },
    { id: "cpu-pipeline", domain: "architecture", label: "CPU instruction pipeline", cues: ["cpu", "instruction", "hazard", "stall", "fetch", "decode"] },
  ],
  memory: [
    { id: "hw-memory", domain: "architecture", label: "Computer memory (RAM/cache)", cues: ["ram", "cache", "heap", "allocation", "gpu memory", "bytes"] },
    { id: "cog-memory", domain: "psychology", label: "Human memory / recall", cues: ["recall", "retention", "spaced", "forgetting", "learner"] },
    { id: "lstm-memory", domain: "ml", label: "Recurrent network memory state", cues: ["lstm", "cell state", "hidden", "sequence"] },
  ],
  partition: [
    { id: "db-partition", domain: "databases", label: "Data partitioning / sharding", cues: ["shard", "database", "table", "replica", "distributed"] },
    { id: "net-partition", domain: "distributed", label: "Network partition (CAP)", cues: ["cap", "consistency", "availability", "network", "split-brain"] },
  ],
  consistency: [
    { id: "dist-consistency", domain: "distributed", label: "Replica consistency (CAP)", cues: ["replica", "cap", "eventual", "linearizable", "distributed"] },
    { id: "acid-consistency", domain: "databases", label: "ACID consistency (constraints)", cues: ["acid", "constraint", "transaction", "invariant"] },
  ],
  activation: [
    { id: "nn-activation", domain: "ml", label: "Neuron activation function", cues: ["relu", "sigmoid", "tanh", "neuron", "nonlinear"] },
    { id: "acct-activation", domain: "product", label: "Account / feature activation", cues: ["account", "user", "license", "onboarding"] },
  ],
  loss: [
    { id: "ml-loss", domain: "ml", label: "Loss / objective function", cues: ["function", "cross-entropy", "mse", "minimize", "gradient", "training"] },
    { id: "pkt-loss", domain: "networking", label: "Packet loss", cues: ["packet", "network", "latency", "udp"] },
  ],
};

export const POLYSEMY_TERMS = Object.keys(POLYSEMY);

const DOMAIN_CUES: Record<string, string[]> = {
  ml: ["neural", "network", "gradient", "backprop", "training", "layer", "loss", "weights", "model", "learning", "activation", "optimizer", "epoch", "transformer", "convolution"],
  databases: ["database", "sql", "table", "schema", "query", "index", "transaction", "relational", "join"],
  distributed: ["replica", "consensus", "partition", "raft", "paxos", "node failure", "cluster", "cap theorem"],
  os: ["process", "thread", "scheduler", "syscall", "kernel mode", "virtual memory", "interrupt"],
};

/** Detect dominant domain of a body of text by cue-word counting. */
export function detectDomain(text: string): string | null {
  const t = text.toLowerCase();
  let best: string | null = null;
  let bestScore = 0;
  for (const [d, cues] of Object.entries(DOMAIN_CUES)) {
    const s = cues.reduce((acc, c) => acc + (t.split(c).length - 1), 0);
    if (s > bestScore) {
      bestScore = s;
      best = d;
    }
  }
  return bestScore >= 3 ? best : null;
}

/** Score each sense of `term` against a context string. */
export function rankSenses(term: string, context: string, domain?: string | null) {
  const senses = POLYSEMY[term] ?? [];
  const t = context.toLowerCase();
  const raw = senses.map((s) => {
    let score = 0.2;
    for (const c of s.cues) if (t.includes(c)) score += 1;
    if (domain && s.domain === domain) score += 1.5;
    return { sense: s, score };
  });
  const total = raw.reduce((a, b) => a + b.score, 0) || 1;
  return raw.map((r) => ({ ...r, p: r.score / total })).sort((a, b) => b.p - a.p);
}

/** Find polysemous terms used in a text; returns flags with candidate senses and context-resolved sense. */
export function findTermFlags(text: string, domain?: string | null) {
  const lower = text.toLowerCase();
  const flags: { term: string; senses: string[]; resolvedSense?: string }[] = [];
  for (const term of POLYSEMY_TERMS) {
    const re = new RegExp(`\\b${term}\\b`, "i");
    if (!re.test(lower)) continue;
    const ranked = rankSenses(term, lower, domain);
    const confident = ranked[0] && ranked[0].p >= 0.55;
    flags.push({
      term,
      senses: ranked.map((r) => r.sense.label),
      resolvedSense: confident ? ranked[0].sense.label : undefined,
    });
  }
  return flags;
}
