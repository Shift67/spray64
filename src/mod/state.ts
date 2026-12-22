import { save } from '../save';

/** 這台車改到一半嗎（還沒按完成） */
export function modOfCar(id: string) { const m = save.mods[id]; return !!m && (m.step !== 'hub' || m.did.wheels || m.did.wing); }
