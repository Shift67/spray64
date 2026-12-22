import type { CarModel } from '../carModel';
import { buildCuneo } from './cuneo';
import { buildHachi } from './hachi';
import { buildKagami } from './kagami';
import { buildKuma } from './kuma';
import { buildMikan } from './mikan';
import { buildMochi } from './mochi';
import { buildR9 } from './r9';
import { buildSanma } from './sanma';
import { buildTofu } from './tofu';

/** 程式生成的車，id 對到 names.ts */
export const BUILD: Record<string, () => CarModel> = { r9: buildR9, mochi: buildMochi, tofu: buildTofu, kuma: buildKuma, sanma: buildSanma, hachi: buildHachi, mikan: buildMikan, kagami: buildKagami, cuneo: buildCuneo };
