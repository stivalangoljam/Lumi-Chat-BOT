export const DEFAULT_MODEL_ID = 'gemini-3.5-flash-lite';
export const HYDROGEN_MODEL_ID = 'gemini-4-hydrogen';

export const MODELS = [
  {
    id: DEFAULT_MODEL_ID,
    label: 'Gemini 3.5 Flash Lite',
    description: 'Fast, lightweight model included in the 5-message free demo.',
    requiresOwnKey: false,
  },
  {
    id: HYDROGEN_MODEL_ID,
    label: 'Gemini 4 Hydrogen',
    description: 'Experimental next-gen model. Requires your own Google AI Studio key.',
    requiresOwnKey: true,
  },
];

export function getModelById(modelId) {
  return MODELS.find((m) => m.id === modelId) || MODELS[0];
}