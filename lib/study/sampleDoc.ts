// Built-in sample chapter (original text) so the workspace is fully usable before any PDF is uploaded.
import type { PdfDoc, PdfPage } from "@/types/workspace";

export const SAMPLE_DOC_ID = "sample_backprop";

const PAGES: string[] = [
  `Chapter 4: Backpropagation and Optimization. A neural network is a parameterized function that maps inputs to outputs through a sequence of layers. Each layer applies a linear transformation using weights and a bias term, followed by a nonlinear activation function such as ReLU or sigmoid. Training a neural network means finding weights that minimize a loss function over a dataset. The loss function measures how far the network predictions are from the target values. Common choices are mean squared error for regression and cross-entropy loss for classification.`,
  `The forward pass computes the output of the network layer by layer. Each layer receives the activations of the previous layer, multiplies them by its weight matrix, adds the bias term, and applies the activation function. The forward pass stores the intermediate activations because they are needed later to compute gradients. At the output layer the loss function compares the prediction with the target and produces a single scalar loss value.`,
  `Backpropagation is the algorithm that computes the gradient of the loss function with respect to every weight in the network. It works by applying the chain rule of calculus backward from the output layer to the input layer. First, the gradient of the loss with respect to the output activations is computed. Then each layer multiplies the incoming gradient by the local derivative of its activation function. Next, the gradient with respect to the weights is obtained by multiplying the local error signal by the stored activations of the previous layer. Finally, the gradient is passed backward to the previous layer, and the process repeats until the input layer is reached.`,
  `Gradient descent uses the gradients from backpropagation to update the weights. Each weight is moved a small step in the direction opposite to its gradient, because the negative gradient points toward lower loss. The size of the step is controlled by the learning rate. A learning rate that is too large causes the loss to oscillate or diverge, whereas a learning rate that is too small leads to very slow convergence. Stochastic gradient descent estimates the gradient on a mini-batch of examples rather than the full dataset, which makes each update cheaper but noisier.`,
  `Vanishing gradients are a major limitation of deep networks. When many layers use saturating activation functions such as sigmoid, the local derivatives are smaller than one, so the gradient shrinks exponentially as it travels backward. As a result the early layers learn extremely slowly. Exploding gradients are the opposite problem, where repeated multiplication by large weights causes the gradient to grow without bound. Gradient clipping limits the norm of the gradient and therefore prevents unstable updates. ReLU activations reduce vanishing gradients because their derivative is exactly one for positive inputs.`,
  `Batch normalization normalizes the activations of each layer using the mean and variance computed over the mini-batch. It then applies a learned scale and shift so the layer can still represent any distribution. Batch normalization stabilizes training because each layer receives inputs with a consistent distribution, which allows higher learning rates. However, batch normalization behaves differently at inference time, where running averages of the mean and variance are used instead of mini-batch statistics. Layer normalization is an alternative that normalizes across features and is preferred in transformers and recurrent networks.`,
  `Convolutional networks apply the same principles to images. A convolution kernel is a small matrix of weights that slides across the input and produces a feature map. During backpropagation the gradient with respect to the kernel is accumulated over every spatial position where the kernel was applied, because the same weights are shared across the image. Zero-padding at the borders changes how many positions contribute to the gradient, which can create edge effects in the learned filters.`,
  `Optimizers extend plain gradient descent. Momentum accumulates an exponentially decaying average of past gradients, which smooths updates and speeds up convergence in narrow valleys. Adam combines momentum with per-parameter adaptive learning rates computed from the squared gradients. Regularization techniques such as L2 weight decay and dropout reduce overfitting by penalizing large weights or randomly disabling neurons during training. Choosing an optimizer is a trade-off: Adam converges quickly but may generalize slightly worse than well-tuned stochastic gradient descent with momentum.`,
  `Worked example: consider a two-layer network with one hidden layer of ReLU units and a softmax output trained with cross-entropy loss. First, compute the forward pass and store the hidden activations. Then compute the output error as the prediction minus the one-hot target, because this is the derivative of cross-entropy combined with softmax. Next, multiply the output error by the hidden activations to obtain the gradient for the output weights. Then propagate the error backward through the output weights and multiply it by the ReLU derivative, which is one for positive hidden units and zero otherwise. Finally, update every weight by subtracting the learning rate times its gradient.`,
];

export function sampleDoc(): { doc: PdfDoc; pages: PdfPage[] } {
  const pages = PAGES.map((text, i) => ({ docId: SAMPLE_DOC_ID, page: 40 + i, text }));
  return {
    doc: {
      id: SAMPLE_DOC_ID,
      name: "Chapter4_Backprop.pdf",
      sizeBytes: PAGES.join(" ").length,
      pageCount: pages.length,
      indexedPages: pages.length,
      folderId: "f_ml",
      addedAt: Date.now() - 2 * 3600_000,
      status: "indexed",
      keyTerms: ["backpropagation", "gradient descent", "batch normalization", "loss function"],
      isSample: true,
    },
    pages,
  };
}
