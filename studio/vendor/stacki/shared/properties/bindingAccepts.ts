
export const BINDING_ACCEPTS = ['text', 'number', 'boolean', 'list', 'object', 'image', 'media'] as const;

export type BindingAccepts = (typeof BINDING_ACCEPTS)[number];
