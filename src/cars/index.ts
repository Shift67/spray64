import type { CarModel } from '../carModel';
import { buildHachi } from './hachi';
import { buildKuma } from './kuma';
import { buildMochi } from './mochi';
import { buildR9 } from './r9';
import { buildSanma } from './sanma';
import { buildTofu } from './tofu';

/** 程式生成的車，id 對到 names.ts */
export const BUILD: Record<string, () => CarModel> = { r9: buildR9, mochi: buildMochi, tofu: buildTofu, kuma: buildKuma, sanma: buildSanma, hachi: buildHachi };
