// De tijdsgrille uit config/tijden.json (wordt mee ingepakt met de functies).
import ruw from '../../../config/tijden.json';
import type { Tijden } from './planner';

export const tijden = ruw as unknown as Tijden;
