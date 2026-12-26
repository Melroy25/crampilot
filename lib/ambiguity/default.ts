import model from "./model.json";
import { createEngine, type ModelFile } from "./engine";

export const engine = createEngine(model as unknown as ModelFile);
export const modelInfo = {
  trainedAt: (model as unknown as ModelFile).trainedAt,
  temperature: (model as unknown as ModelFile).temperature,
  metrics: (model as unknown as ModelFile).metrics,
};
