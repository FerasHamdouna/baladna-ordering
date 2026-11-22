/** Prices are stored as integer agorot (1 ILS = 100 agorot) and exposed as ILS numbers. */
export const toAgorot = (ils: number): number => Math.round(ils * 100)
export const toIls = (agorot: number): number => agorot / 100
