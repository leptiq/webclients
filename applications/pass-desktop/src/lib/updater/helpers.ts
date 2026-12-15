import { randomBytes } from 'crypto';

export const calculateUpdateDistribution = () => randomBytes(4).readUint32LE() / Math.pow(2, 32);
