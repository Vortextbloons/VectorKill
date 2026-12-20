/**
 * Hand-drawn silhouettes for every mutation, keyed by mutation id. Each entry
 * is [silhouette, face, detail] in the shared 48x48 viewBox (the one icon
 * convention used by items, mutations, and skill nodes alike): dark stroked
 * silhouette, accent-coloured face, and cream engraved detail on top. Every
 * part is bespoke per mutation — no shared placeholder faces or details.
 */
export type MutationIconPaths = readonly [silhouette: string, face: string, detail: string];

export const MUTATION_ICONS: Record<string, MutationIconPaths> = {
  // ---- Kensei / Kinetic Slash ----
  sky_juggler: [
    'M3 39L24 3L45 39L24 26Z',
    'M16 32L24 14L32 32Z',
    'M24 34V27 M20 30L24 26L28 30 M10 42H18 M30 42H38',
  ],
  pinball_edge: [
    'M4 6H44L12 35L36 28L42 43L4 42L31 13Z',
    'M19 24a5 5 0 1 0 10 0a5 5 0 1 0 -10 0',
    'M8 9L12 13 M40 9L36 13 M10 39L14 35 M38 39L34 35 M24 24h.1',
  ],
  ink_brand: [
    'M24 2Q57 42 24 46Q-9 42 24 2Z',
    'M17 24a7 7 0 1 0 14 0a7 7 0 1 0 -14 0',
    'M24 37V43 M16 39V44 M32 39V44 M18 16L22 20',
  ],
  spirit_loom: [
    'M3 6L45 15L24 45Z',
    'M15 14L35 18L24 36Z',
    'M24 8V40 M10 10L38 20 M38 12L16 32 M24 24h.1',
  ],
  skewer_volley: [
    'M2 38L27 12L44 4L36 21L10 46Z',
    'M10 38L28 16L34 10L14 42Z',
    'M14 30L19 27 M20 24L25 21 M26 18L31 15 M38 8L42 4',
  ],
  gravity_well: [
    'M4 26A20 20 0 1 1 24 44L31 32A11 11 0 1 0 15 24L26 19L14 37Z',
    'M20 22a4 4 0 1 0 8 0a4 4 0 1 0 -8 0',
    'M8 18Q14 8 24 6 M40 30Q34 40 24 42',
  ],
  echo_archer: [
    'M2 42V26L11 11L17 23L24 3L31 23L37 11L46 26V42Z',
    'M20 40V18L24 8L28 18V40Z',
    'M6 18Q10 26 6 34 M42 18Q38 26 42 34 M24 24h.1',
  ],
  vacuum_cut: [
    'M6 8H42L32 22V34Q32 42 24 42Q16 42 16 34V22Z',
    'M12 12H36L28 20H20Z M24 24L29 31L24 38L19 31Z',
    'M14 16H20 M34 16H28 M24 20V24',
  ],
  orbiting_edge: [
    'M6 26a16 16 0 1 0 32 0a16 16 0 1 0 -32 0 M15 26a7 7 0 1 0 14 0a7 7 0 1 0 -14 0 M36 2L46 12L37 15L32 7Z',
    'M17 26a5 5 0 1 0 10 0a5 5 0 1 0 -10 0',
    'M22 8V12 M40 26H36 M37 6L42 11',
  ],
  far_crescent: [
    'M3 35 Q10 7 24 3 Q38 7 45 35 Q33 21 24 19 Q15 21 3 35 Z M5 41 Q24 31 43 41',
    'M13 33 Q17 13 24 10 Q31 13 35 33 Q28 23 24 22 Q20 23 13 33 Z',
    'M6 45 H16 M32 45 H42 M18 38 Q24 35 30 38 M24 27h.1',
  ],

  // ---- Yumi / Spirit Bow ----
  ricochet_fletching: [
    'M5 43L18 20L27 31L38 12L45 5L44 16L34 26L28 36L22 28L12 45Z',
    'M36 10L43 7L41 16L35 18Z M22 24L27 30L23 34Z',
    'M12 38L22 22L28 30 M12 12h.1 M36 34h.1',
  ],

  // ---- Universal ----
  enfeebling_edge: [
    'M6 7L24 17L42 7V15L24 25L6 15Z M6 23L24 33L42 23V31L24 42L6 31Z',
    'M14 27L24 21L34 27L24 33Z',
    'M24 4V10 M4 19L10 22 M44 19L38 22',
  ],
  verdant_cadence: [
    'M7 37Q3 8 42 5Q43 41 15 40Z M5 44L19 30',
    'M22 14H28V21H35V27H28V34H22V27H15V21H22Z',
    'M6 11H13 M9 8V14 M35 38H43 M39 34V42',
  ],
  twin_cadence: [
    'M6 24a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M11 24a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M24 24a9 9 0 1 0 18 0a9 9 0 1 0 -18 0 M29 24a4 4 0 1 0 8 0a4 4 0 1 0 -8 0',
    'M11 24a4 4 0 1 0 8 0a4 4 0 1 0 -8 0 M29 24a4 4 0 1 0 8 0a4 4 0 1 0 -8 0',
    'M15 9V13 M33 9V13 M15 35V39 M33 35V39 M24 24h.1',
  ],
  mark_of_ruin: [
    'M24 3L45 24L24 45L3 24Z M24 13L35 24L24 35L13 24Z',
    'M24 18L28 24L24 30L20 24Z',
    'M24 6V10 M24 38V42 M6 24H10 M38 24H42',
  ],
  frenzy_tempo: [
    'M24 42 Q6 30 8 16 Q12 6 22 12 Q24 14 24 16 Q24 14 26 12 Q36 6 40 16 Q42 30 24 42 Z',
    'M24 36 Q13 28 15 19 Q18 13 24 19 Q30 13 33 19 Q35 28 24 36 Z',
    'M10 24 H18 L21 16 L25 32 L28 24 H38',
  ],
  executioners_edge: [
    'M12 11 Q12 4 24 4 Q36 4 36 11 V26 Q36 32 32 34 V41 H27 V36 H21 V41 H16 V34 Q12 32 12 26 Z',
    'M16 12 Q24 8 32 12 V17 Q24 13 16 17 Z',
    'M18 24 h.1 M30 24 h.1 M24 27 L21 32 H27 Z M18 38 H18.1 M24 38 H24.1 M30 38 H30.1',
  ],
  phase_shifter: [
    'M8 24 a16 16 0 1 0 32 0 a16 16 0 1 0 -32 0 M12 24 a12 12 0 1 0 24 0 a12 12 0 1 0 -24 0',
    'M24 17 L31 24 L24 31 L17 24 Z',
    'M24 15 a9 9 0 1 0 .1 0 M8 8 L12 12 M40 8 L36 12 M8 40 L12 36 M40 40 L36 36',
  ],
  titan_frame: [
    'M24 4 L40 10 V24 Q40 36 24 44 Q8 36 8 24 V10 Z',
    'M24 10 L34 14 V24 Q34 32 24 37 Q14 32 14 24 V14 Z',
    'M24 16 V29 M17 20 L21 26 M31 20 L27 26 M4 44 H14 M34 44 H44',
  ],

  // ---- Kensei passive & ability ----
  slipstream_surge: [
    'M8 37 Q24 29 40 37 Q24 45 8 37 Z M12 27 Q24 20 36 27 Q24 34 12 27 Z M16 18 Q24 13 32 18 Q24 23 16 18 Z',
    'M12 27 Q24 20 36 27 Q24 34 12 27 Z',
    'M24 35 V15 M20 19 L24 14 L28 19',
  ],
  blood_tempo: [
    'M24 5 Q36 20 38 30 Q39 41 24 43 Q9 41 10 30 Q12 20 24 5 Z',
    'M24 21 Q31 29 31 34 Q31 40 24 40 Q17 40 17 34 Q17 29 24 21 Z',
    'M13 30 H19 L21 25 L24 35 L26 30 H35 M10 12 L14 16 M38 12 L34 16',
  ],
  resonant_edge: [
    'M24 6 L27 14 L36 10 L33 19 L42 19 L35 25 L40 33 L31 31 L29 40 L24 33 L19 40 L17 31 L8 33 L13 25 L6 19 L15 19 L12 10 L21 14 Z',
    'M24 18 L29 24 L24 30 L19 24 Z',
    'M24 2 V5 M10 8 L12 11 M38 8 L36 11 M4 24 H7 M41 24 H44 M24 43 V46 M24 24h.1',
  ],
  phantom_stride: [
    'M28 30 Q38 24 44 30 Q42 40 32 42 Q24 40 28 30 Z M16 20 Q24 15 29 20 Q27 28 19 29 Q13 27 16 20 Z M6 10 Q12 6 16 10 Q14 16 8 16 Q4 14 6 10 Z',
    'M28 30 Q38 24 44 30 Q42 40 32 42 Q24 40 28 30 Z',
    'M9 24 Q20 34 33 35 M34 31 Q38 33 40 37',
  ],
  twin_tempest: [
    'M7 24 a17 17 0 1 0 34 0 a17 17 0 1 0 -34 0 M11 24 a13 13 0 1 0 26 0 a13 13 0 1 0 -26 0 M15 24 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M19 24 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0',
    'M20 24 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0',
    'M14 14 L34 34 M34 14 L14 34',
  ],

  // ---- Yumi passive & ability ----
  still_eye: [
    'M9 22 a15 15 0 1 0 30 0 a15 15 0 1 0 -30 0 M13 22 a11 11 0 1 0 22 0 a11 11 0 1 0 -22 0',
    'M16 22 a8 8 0 1 0 16 0 a8 8 0 1 0 -16 0',
    'M16 22 H32 M14 39 Q24 44 34 39 M19 44 H29',
  ],
  hunters_mark: [
    'M11 24 a13 13 0 1 0 26 0 a13 13 0 1 0 -26 0 M15 24 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0',
    'M21 24 a3.5 3.5 0 1 0 7 0 a3.5 3.5 0 1 0 -7 0',
    'M24 4 V11 M24 37 V44 M4 24 H11 M37 24 H44 M5 43 L20 28 M11 37 L14 40 M17 31 L20 34 M4 37 L4 43 L10 43',
  ],
  triple_dawn: [
    'M5 5 H11 L23 36 L20 37 Z M21 5 H27 L25 39 H23 Z M43 5 H37 L25 36 L28 37 Z',
    'M21 5 H27 L25 39 H23 Z',
    'M10 42 Q24 35 38 42 M24 42 h.1 M8 12 L12 16 M40 12 L36 16',
  ],
  rapid_dawn: [
    'M8 40 L28 18 L32 24 L12 44 Z M24 12 L44 4 L38 24 L30 20 Z',
    'M24 12 L44 4 L38 24 L30 20 Z',
    'M13 30 A9 9 0 1 1 23 39 M18 39 L23 39 L21 34 M4 32 L11 25 M7 42 L14 35',
  ],
  frostfall_ring: [
    'M10 26 a14 14 0 1 0 28 0 a14 14 0 1 0 -28 0 M14 26 a10 10 0 1 0 20 0 a10 10 0 1 0 -20 0 M7 2 L11 8 L3 8 Z M21 1 L25 7 L17 7 Z M35 2 L39 8 L31 8 Z',
    'M24 19 L27 26 L24 33 L21 26 Z',
    'M24 20 V32 M19 23 L29 29 M29 23 L19 29 M12 18 V22 M36 18 V22 M10 40 L14 44 M38 40 L34 44',
  ],
  boomerang_arc: [
    'M8 10 Q38 4 40 24 Q38 44 8 38 L14 29 Q28 33 29 24 Q28 15 14 19 Z',
    'M15 14 Q34 11 35 24 Q34 37 15 34 L18 28 Q26 30 26 24 Q26 18 18 20 Z',
    'M8 15 L14 12 M8 33 L14 36 M37 24 H42',
  ],
  hang_time_anchor: [
    'M21 4 H27 V14 H35 V19 H27 V32 Q36 30 40 22 L45 25 Q39 42 24 44 Q9 42 3 25 L8 22 Q12 30 21 32 V19 H13 V14 H21 Z',
    'M24 7 A3.5 3.5 0 1 0 24.1 7 M11 30 Q24 40 37 30 Q24 35 11 30 Z',
    'M6 12 H14 M34 12 H42 M24 38 V43',
  ],
  sky_step_vault: [
    'M4 38 Q24 2 44 38 L37 40 Q24 14 11 40 Z M18 39 H30 L24 45 Z',
    'M12 31 Q24 11 36 31 Q24 21 12 31 Z',
    'M24 12 V20 M20 16 L24 11 L28 16 M8 43 H16 M32 43 H40',
  ],
  rolling_squall: [
    'M6 12 Q24 4 42 12 Q36 22 24 24 Q32 28 34 33 Q24 39 14 35 Q18 30 14 25 Q8 20 6 12 Z M18 42 H30 L24 46 Z',
    'M14 14 Q24 10 34 14 Q29 20 24 20 Q19 20 14 14 Z',
    'M8 8 Q18 2 28 5 M38 22 L44 20 M4 28 L10 27 M20 39 L28 39',
  ],
  stillwater_step: [
    'M26 3 Q40 20 40 31 Q40 44 26 45 Q12 44 12 31 Q12 18 26 3 Z M6 32 Q12 34 16 32 M5 40 Q12 42 16 40',
    'M26 16 Q33 25 33 31 Q33 38 26 38 Q19 38 19 31 Q19 25 26 16 Z',
    'M17 26 Q22 30 26 26 Q30 22 35 26 M24 24h.1 M8 18 Q11 20 14 19 M34 19 Q37 20 40 18',
  ],
  anchored_cyclone: [
    'M8 8 H40 L32 20 L37 28 L28 33 L32 42 H16 L20 33 L11 28 L16 20 Z',
    'M16 14 H32 L27 21 H21 Z M21 27 H27 L24 34 Z',
    'M24 38 V44 M12 44 H36 M18 41 H30 M24 24h.1 M5 8 H8 M40 8 H43',
  ],
  shutter_freeze: [
    'M24 4 L42 14 L42 34 L24 44 L6 34 L6 14 Z M24 13 L33 19 L33 29 L24 35 L15 29 L15 19 Z',
    'M24 17 L30 24 L24 31 L18 24 Z',
    'M24 4 V13 M42 14 L33 19 M42 34 L33 29 M24 44 V35 M6 34 L15 29 M6 14 L15 19',
  ],
  horizon_sweep: [
    'M4 38 L22 24 L10 8 Q34 8 44 24 Q34 40 10 40 Z',
    'M16 14 Q32 14 39 24 Q32 34 16 34 L25 24 Z',
    'M4 24 H18 M28 12 L34 16 M28 36 L34 32 M42 24 H46',
  ],
  dawn_lance: [
    'M4 24 L16 15 V20 H30 L26 12 L44 24 L26 36 L30 28 H16 V33 Z',
    'M10 24 L16 19 V22 H34 L39 24 L34 26 H16 V29 Z',
    'M6 12 L14 18 M6 36 L14 30 M20 24 H32',
  ],
  curtain_barrage: [
    'M4 6 H11 V31 L7.5 39 L4 31 Z M15 6 H22 V35 L18.5 43 L15 35 Z M26 6 H33 V35 L29.5 43 L26 35 Z M37 6 H44 V31 L40.5 39 L37 31 Z',
    'M6 9 H9 V27 H6 Z M17 9 H20 V31 H17 Z M28 9 H31 V31 H28 Z M39 9 H42 V27 H39 Z',
    'M2 20 H46 M2 44 H46',
  ],
  orbital_halo: [
    'M6 24 a18 18 0 1 0 36 0 a18 18 0 1 0 -36 0 M13 24 a11 11 0 1 0 22 0 a11 11 0 1 0 -22 0 M22 2 H26 V10 H22 Z M22 38 H26 V46 H22 Z',
    'M20 24 L24 19 L28 24 L24 29 Z',
    'M3 24 H9 M39 24 H45 M10 10 L14 14 M38 10 L34 14',
  ],
};

export function getMutationIcon(id: string): MutationIconPaths | undefined {
  return MUTATION_ICONS[id];
}
