/* ==========================================================================
   TENSEGRITY QUEST — Gold-Line Architectural Somatic Diagram Engine (v2.1.0)
   Covers all 66 exercises + custom moves with geometric joint nodes,
   ghost start postures, soft-joint halos, 360° rib breath auras, and calm
   tempo-synced interpolation (zero flashing, 100% offline, dark & light themes).
   ========================================================================== */

window.TQ_DIAGRAMS = (function () {
  const VIEW_W = 540;
  const VIEW_H = 264;

  /* ------------------------------------------------------------------------
     18 ANATOMICAL POSTURE ARCHETYPES
     Each pose defines start & target joint coordinates:
     { head, shoulder, hip, knee, ankle, elbow, hand,
       knee2?, ankle2?, elbow2?, hand2?,
       softJoint: 'knee'|'elbow'|'shoulder'|'hip'|'ankle'|'neck',
       prop: 'desk'|'wall'|'chair'|'trx'|'band'|'ball'|'roller'|'step'|'mat'|'bosu'|'none',
       footFloorY, arrow, callouts }
     ------------------------------------------------------------------------ */
  const ARCHETYPES = {
    desk_hinge: {
      prop: 'desk',
      softJoint: 'knee',
      breathAt: 'rib',
      softLabel: '5% Soft Knee',
      softSub: 'Stop 10° shy of lockout',
      breathLabel: '360° Rib Breath',
      breathSub: 'Back ribs expand on hinge',
      motionLabel: 'Hips glide back',
      motionArrow: 'M 200 122 Q 180 124 168 138',
      start: {
        head: [216, 36], shoulder: [214, 58], hip: [210, 122],
        knee: [216, 179], ankle: [212, 234],
        elbow: [244, 96], hand: [292, 116]
      },
      target: {
        head: [241, 90], shoulder: [224, 104], hip: [172, 144],
        knee: [220, 180], ankle: [212, 234],
        elbow: [266, 126], hand: [314, 116]
      }
    },

    single_leg_hinge: {
      prop: 'mat',
      softJoint: 'knee',
      breathAt: 'rib',
      softLabel: 'Soft Stance Knee',
      softSub: 'Micro-bend + level hips',
      breathLabel: '360° Core Brace',
      breathSub: 'Long line crown to heel',
      motionLabel: 'Back heel reaches long',
      motionArrow: 'M 192 214 Q 152 204 126 164',
      start: {
        head: [246, 38], shoulder: [244, 60], hip: [240, 124],
        knee: [245, 180], ankle: [242, 234],
        knee2: [228, 182], ankle2: [216, 230],
        elbow: [256, 102], hand: [260, 144]
      },
      target: {
        head: [316, 106], shoulder: [296, 114], hip: [236, 134],
        knee: [248, 184], ankle: [242, 234],
        knee2: [178, 140], ankle2: [122, 146],
        elbow: [298, 154], hand: [300, 192]
      }
    },

    trx_row: {
      prop: 'trx',
      softJoint: 'elbow',
      breathAt: 'rib',
      softLabel: 'Soft Elbows',
      softSub: 'Never hang on shoulder capsule',
      breathLabel: 'Knit Ribs Down',
      breathSub: 'Exhale as chest glides up',
      motionLabel: 'Blades draw down & back',
      motionArrow: 'M 222 146 Q 248 124 276 112',
      start: {
        head: [188, 92], shoulder: [204, 110], hip: [252, 158],
        knee: [294, 196], ankle: [332, 234],
        elbow: [250, 96], hand: [298, 82]
      },
      target: {
        head: [242, 54], shoulder: [256, 74], hip: [284, 134],
        knee: [310, 184], ankle: [332, 234],
        elbow: [240, 108], hand: [288, 88]
      }
    },

    wall_press: {
      prop: 'wall',
      softJoint: 'elbow',
      breathAt: 'rib',
      softLabel: 'Soft Elbows + Serratus',
      softSub: 'Push gently away from wall',
      breathLabel: '360° Rib Anchor',
      breathSub: 'Ribs stay softly stacked',
      motionLabel: 'Smooth scapular glide',
      motionArrow: 'M 244 82 Q 258 76 272 82',
      start: {
        head: [232, 44], shoulder: [236, 66], hip: [222, 128],
        knee: [212, 182], ankle: [200, 234],
        elbow: [274, 96], hand: [318, 82]
      },
      target: {
        head: [256, 52], shoulder: [262, 74], hip: [236, 132],
        knee: [218, 184], ankle: [200, 234],
        elbow: [284, 112], hand: [318, 82]
      }
    },

    standing_band_press: {
      prop: 'band',
      softJoint: 'knee',
      breathAt: 'rib',
      softLabel: 'Soft Athletic Stance',
      softSub: 'Knees 5% unlocked, ribs steady',
      breathLabel: 'Anti-Rotation Breath',
      breathSub: 'Exhale while pressing straight',
      motionLabel: 'Press out smoothly',
      motionArrow: 'M 250 100 L 298 100',
      start: {
        head: [220, 38], shoulder: [218, 60], hip: [216, 126],
        knee: [222, 181], ankle: [216, 234],
        elbow: [234, 98], hand: [250, 96]
      },
      target: {
        head: [220, 38], shoulder: [218, 60], hip: [216, 126],
        knee: [222, 181], ankle: [216, 234],
        elbow: [264, 96], hand: [308, 96]
      }
    },

    squat_sit: {
      prop: 'chair',
      softJoint: 'knee',
      breathAt: 'rib',
      softLabel: 'Mid-Range Soft Knees',
      softSub: 'Track cleanly over 2nd toe',
      breathLabel: '360° Piston Breath',
      breathSub: 'Inhale down · exhale to rise',
      motionLabel: 'Hips lower toward edge',
      motionArrow: 'M 218 124 Q 194 140 192 166',
      start: {
        head: [242, 38], shoulder: [240, 60], hip: [236, 124],
        knee: [242, 179], ankle: [238, 234],
        elbow: [266, 94], hand: [298, 86]
      },
      target: {
        head: [238, 84], shoulder: [226, 104], hip: [194, 158],
        knee: [248, 178], ankle: [238, 234],
        elbow: [268, 114], hand: [308, 106]
      }
    },

    standing_single_leg: {
      prop: 'wall',
      softJoint: 'knee',
      breathAt: 'rib',
      softLabel: '5% Soft Stance Knee',
      softSub: 'Never snap knee back',
      breathLabel: 'Tall Stacked Spine',
      breathSub: 'Unclenched toes & jaw',
      motionLabel: 'Slow controlled lift',
      motionArrow: 'M 262 214 Q 280 186 278 156',
      start: {
        head: [232, 38], shoulder: [230, 60], hip: [228, 124],
        knee: [234, 179], ankle: [230, 234],
        knee2: [236, 180], ankle2: [238, 234],
        elbow: [264, 92], hand: [316, 94]
      },
      target: {
        head: [232, 36], shoulder: [230, 58], hip: [228, 122],
        knee: [234, 178], ankle: [230, 234],
        knee2: [272, 146], ankle2: [274, 198],
        elbow: [264, 90], hand: [316, 92]
      }
    },

    standing_sway_carry: {
      prop: 'mat',
      softJoint: 'knee',
      breathAt: 'rib',
      softLabel: 'Soft Unlocked Knees',
      softSub: 'Weight glides heel to toe',
      breathLabel: 'Panoramic 360° Breath',
      breathSub: 'Soft eyes · calm nervous system',
      motionLabel: 'Gentle fascial sway',
      motionArrow: 'M 226 68 Q 254 58 282 68',
      start: {
        head: [242, 38], shoulder: [240, 60], hip: [240, 124],
        knee: [244, 179], ankle: [242, 234],
        elbow: [246, 102], hand: [252, 142]
      },
      target: {
        head: [266, 40], shoulder: [262, 62], hip: [254, 125],
        knee: [252, 179], ankle: [242, 234],
        elbow: [272, 102], hand: [280, 140]
      }
    },

    seated_scapular: {
      prop: 'chair',
      softJoint: 'shoulder',
      breathAt: 'rib',
      softLabel: 'Gliding Shoulder Blades',
      softSub: 'Down & wide — neck stays soft',
      breathLabel: '360° Seated Breath',
      breathSub: 'Grow tall on sit bones',
      motionLabel: 'Smooth open & glide',
      motionArrow: 'M 250 100 Q 272 90 296 96',
      start: {
        head: [216, 48], shoulder: [214, 72], hip: [212, 144],
        knee: [272, 152], ankle: [272, 234],
        elbow: [224, 114], hand: [262, 114]
      },
      target: {
        head: [216, 46], shoulder: [214, 70], hip: [212, 144],
        knee: [272, 152], ankle: [272, 234],
        elbow: [222, 106], hand: [274, 88]
      }
    },

    seated_spiral: {
      prop: 'chair',
      softJoint: 'shoulder',
      breathAt: 'rib',
      softLabel: 'Ribcage Spiral',
      softSub: 'Hips quiet · upper ribs glide',
      breathLabel: 'Long Vagal Exhale',
      breathSub: 'Exhale deeper into spiral',
      motionLabel: 'Sweep open gently',
      motionArrow: 'M 268 92 Q 248 64 196 74',
      start: {
        head: [224, 48], shoulder: [222, 72], hip: [220, 144],
        knee: [280, 152], ankle: [280, 234],
        elbow: [254, 104], hand: [286, 112]
      },
      target: {
        head: [218, 48], shoulder: [220, 72], hip: [220, 144],
        knee: [280, 152], ankle: [280, 234],
        elbow: [188, 92], hand: [154, 84]
      }
    },

    seated_desk_hands: {
      prop: 'desk',
      softJoint: 'elbow',
      breathAt: 'rib',
      softLabel: 'Soft Wrist & Elbow',
      softSub: 'Slow lowering · zero snapping',
      breathLabel: 'Relaxed Shoulders',
      breathSub: 'Drop collarbones away from ears',
      motionLabel: 'Gentle press & lift',
      motionArrow: 'M 304 114 Q 312 100 304 88',
      start: {
        head: [216, 48], shoulder: [214, 72], hip: [212, 144],
        knee: [268, 152], ankle: [268, 234],
        elbow: [252, 116], hand: [298, 118]
      },
      target: {
        head: [216, 48], shoulder: [214, 72], hip: [212, 144],
        knee: [268, 152], ankle: [268, 234],
        elbow: [252, 114], hand: [302, 102]
      }
    },

    seated_feet_ankles: {
      prop: 'chair',
      softJoint: 'ankle',
      breathAt: 'rib',
      softLabel: 'Active Foot Arch & Ankle',
      softSub: 'Knees quiet · toes long, not curled',
      breathLabel: 'Tall Seated Posture',
      breathSub: 'Calm rhythmic breathing',
      motionLabel: 'Lift & dome arch',
      motionArrow: 'M 288 228 Q 306 206 312 186',
      start: {
        head: [214, 48], shoulder: [212, 72], hip: [210, 144],
        knee: [270, 152], ankle: [270, 234],
        elbow: [232, 114], hand: [258, 140]
      },
      target: {
        head: [214, 48], shoulder: [212, 72], hip: [210, 144],
        knee: [274, 150], ankle: [306, 206],
        elbow: [232, 114], hand: [258, 140]
      }
    },

    quadruped_core: {
      prop: 'mat',
      softJoint: 'elbow',
      breathAt: 'rib',
      softLabel: 'Micro-Bent Elbows',
      softSub: 'Press floor away · no elbow lock',
      breathLabel: '360° Rib Suspension',
      breathSub: 'Exhale to lift belly softly',
      motionLabel: 'Controlled reach / shift',
      motionArrow: 'M 294 128 L 352 124',
      start: {
        head: [316, 126], shoulder: [290, 134], hip: [204, 142],
        knee: [200, 224], ankle: [152, 234],
        knee2: [208, 224], ankle2: [160, 234],
        elbow: [292, 180], hand: [292, 234]
      },
      target: {
        head: [318, 124], shoulder: [292, 132], hip: [204, 140],
        knee: [200, 224], ankle: [152, 234],
        knee2: [148, 148], ankle2: [96, 150],
        elbow: [332, 128], hand: [374, 124]
      }
    },

    half_kneeling: {
      prop: 'mat',
      softJoint: 'elbow',
      breathAt: 'rib',
      softLabel: 'Soft Top Elbow',
      softSub: 'Stop shy of lockout · ribs down',
      breathLabel: 'Exhale on Press',
      breathSub: 'No low-back flaring',
      motionLabel: 'Press gently overhead',
      motionArrow: 'M 254 88 L 254 38',
      start: {
        head: [236, 68], shoulder: [234, 92], hip: [230, 156],
        knee: [286, 168], ankle: [286, 234],
        knee2: [224, 226], ankle2: [176, 234],
        elbow: [248, 128], hand: [254, 96]
      },
      target: {
        head: [236, 68], shoulder: [234, 92], hip: [230, 156],
        knee: [286, 168], ankle: [286, 234],
        knee2: [224, 226], ankle2: [176, 234],
        elbow: [244, 68], hand: [246, 36]
      }
    },

    plank_prone: {
      prop: 'mat',
      softJoint: 'shoulder',
      breathAt: 'rib',
      softLabel: 'Active Shoulder Push',
      softSub: 'Soft elbows · glutes & core braced',
      breathLabel: '360° Rib Hold',
      breathSub: 'Stop early if low back dips',
      motionLabel: 'Steady tensegrity line',
      motionArrow: 'M 224 148 L 296 142',
      start: {
        head: [344, 152], shoulder: [316, 160], hip: [236, 174],
        knee: [172, 196], ankle: [118, 232],
        elbow: [312, 224], hand: [350, 234]
      },
      target: {
        head: [344, 144], shoulder: [316, 152], hip: [236, 166],
        knee: [172, 192], ankle: [118, 232],
        elbow: [312, 224], hand: [350, 234]
      }
    },

    side_lying: {
      prop: 'mat',
      softJoint: 'hip',
      breathAt: 'rib',
      softLabel: 'Stacked Neutral Pelvis',
      softSub: 'Top hip slightly forward, no roll',
      breathLabel: 'Side-Rib Breath',
      breathSub: 'Exhale on slow lift',
      motionLabel: 'Slow controlled lift',
      motionArrow: 'M 156 206 Q 154 176 164 152',
      start: {
        head: [344, 198], shoulder: [314, 206], hip: [238, 214],
        knee: [182, 220], ankle: [128, 226],
        knee2: [182, 212], ankle2: [128, 216],
        elbow: [324, 230], hand: [354, 226]
      },
      target: {
        head: [344, 198], shoulder: [314, 206], hip: [238, 214],
        knee: [182, 220], ankle: [128, 226],
        knee2: [182, 186], ankle2: [130, 164],
        elbow: [324, 230], hand: [354, 226]
      }
    },

    supine_bridge: {
      prop: 'mat',
      softJoint: 'hip',
      breathAt: 'rib',
      softLabel: 'Ribs Down · Glutes Drive',
      softSub: 'Lift hips as one plank — no back arch',
      breathLabel: 'Exhale to Lift',
      breathSub: 'Pelvic floor lifts gently upward',
      motionLabel: 'Hips float smoothly up',
      motionArrow: 'M 252 216 L 252 172',
      start: {
        head: [148, 218], shoulder: [184, 226], hip: [254, 226],
        knee: [302, 174], ankle: [328, 234],
        elbow: [216, 232], hand: [256, 234]
      },
      target: {
        head: [148, 218], shoulder: [184, 226], hip: [256, 178],
        knee: [310, 166], ankle: [328, 234],
        elbow: [216, 232], hand: [256, 234]
      }
    },

    supine_dead_bug: {
      prop: 'mat',
      softJoint: 'knee',
      breathAt: 'rib',
      softLabel: 'Low Back Anchored',
      softSub: 'Stop reach before ribs pop up',
      breathLabel: 'Exhale on Reach',
      breathSub: 'Deep corset wrap on exhale',
      motionLabel: 'Opposite reach long',
      motionArrow: 'M 314 150 Q 348 166 370 198',
      start: {
        head: [148, 218], shoulder: [184, 226], hip: [256, 226],
        knee: [262, 166], ankle: [314, 166],
        knee2: [258, 172], ankle2: [310, 172],
        elbow: [186, 182], hand: [190, 138]
      },
      target: {
        head: [148, 218], shoulder: [184, 226], hip: [256, 226],
        knee: [262, 166], ankle: [314, 166],
        knee2: [314, 198], ankle2: [368, 206],
        elbow: [152, 196], hand: [118, 174]
      }
    },

    supine_vagal_breath: {
      prop: 'mat',
      softJoint: 'hip',
      breathAt: 'rib',
      softLabel: 'Supported Floor Reset',
      softSub: 'Zero orthostatic strain · soft jaw',
      breathLabel: '360° Vagal Breath',
      breathSub: '4s calm inhale · 7s slow exhale',
      motionLabel: 'Side & back ribs expand',
      motionArrow: 'M 218 202 Q 218 178 218 164',
      start: {
        head: [144, 216], shoulder: [182, 226], hip: [254, 226],
        knee: [304, 176], ankle: [334, 234],
        elbow: [204, 224], hand: [222, 202]
      },
      target: {
        head: [144, 216], shoulder: [182, 224], hip: [254, 226],
        knee: [304, 176], ankle: [334, 234],
        elbow: [204, 218], hand: [224, 190]
      }
    }
  };

  /* ------------------------------------------------------------------------
     EXPLICIT MAPPING OF ALL 66 EXERCISES -> ARCHETYPE + CUSTOM PROP/CUES
     ------------------------------------------------------------------------ */
  const EXERCISE_MAP = {
    // Shoulders
    trx_rows: { arch: 'trx_row', prop: 'trx' },
    banded_external_rotations: { arch: 'seated_scapular', prop: 'chair', motionLabel: 'Rotate forearms wide' },
    banded_pull_aparts: { arch: 'seated_scapular', prop: 'chair', motionLabel: 'Draw blades together' },
    wall_slides_forearms: { arch: 'wall_press', prop: 'wall', motionLabel: 'Slide forearms up wall' },
    pushup_plus_incline: { arch: 'wall_press', prop: 'wall', motionLabel: 'Protract blades at top' },
    quadruped_weight_shifts: { arch: 'quadruped_core', prop: 'mat', motionLabel: 'Gentle circles over wrists' },
    quadruped_screw_hands: { arch: 'quadruped_core', prop: 'mat', motionLabel: 'Spiral hands outward' },
    isometric_wall_push: { arch: 'wall_press', prop: 'wall', motionLabel: 'Steady isometric press' },
    prone_ytw_bench: { arch: 'plank_prone', prop: 'mat', motionLabel: 'Float arms into Y · T · W' },
    side_lying_ext_rot: { arch: 'side_lying', prop: 'mat', softLabel: 'Tucked Soft Elbow', motionLabel: 'Rotate forearm gently up' },
    half_kneeling_overhead_press: { arch: 'half_kneeling', prop: 'mat' },
    lat_pulldown_band: { arch: 'seated_scapular', prop: 'chair', motionLabel: 'Draw elbows to back pockets' },
    pushups_fists_handles: { arch: 'plank_prone', prop: 'mat', motionLabel: 'Neutral wrists · slow lower' },
    wrist_curls_eccentric: { arch: 'seated_desk_hands', prop: 'desk', motionLabel: '4s slow eccentric lower' },

    // Core
    dead_bug_wall: { arch: 'supine_dead_bug', prop: 'mat' },
    pallof_press: { arch: 'standing_band_press', prop: 'band' },
    stir_the_pot: { arch: 'quadruped_core', prop: 'ball', motionLabel: 'Tiny slow circles on ball' },
    bird_dog_counter_tension: { arch: 'quadruped_core', prop: 'mat', motionLabel: 'Opposite hand & heel reach' },
    forearm_plank: { arch: 'plank_prone', prop: 'mat' },
    side_plank_modified: { arch: 'side_lying', prop: 'mat', softLabel: 'Soft Bottom Shoulder', motionLabel: 'Lift waist off mat' },
    suitcase_carry: { arch: 'standing_sway_carry', prop: 'mat', motionLabel: 'Stay level against side pull' },
    farmers_carry: { arch: 'standing_sway_carry', prop: 'mat', motionLabel: 'Tall slow grounded steps' },
    bear_crawl_hover: { arch: 'quadruped_core', prop: 'mat', motionLabel: 'Hover knees 1 inch off mat' },
    heavy_door_pull: { arch: 'trx_row', prop: 'trx', motionLabel: 'Counterweight lean & pull' },
    band_woodchop: { arch: 'standing_band_press', prop: 'band', motionLabel: 'Smooth diagonal spiral' },
    hollow_body_tucked: { arch: 'supine_dead_bug', prop: 'mat', motionLabel: 'Compact rib-to-pelvis hold' },

    // Lower
    glute_bridge_bosu: { arch: 'supine_bridge', prop: 'mat' },
    banded_lateral_walks: { arch: 'standing_sway_carry', prop: 'mat', motionLabel: 'Soft-knee side steps' },
    box_or_goblet_squat: { arch: 'squat_sit', prop: 'chair' },
    wall_sit_iso: { arch: 'squat_sit', prop: 'wall', motionLabel: 'Hold 45–60° mid-range' },
    barre_calf_raises: { arch: 'standing_single_leg', prop: 'wall', softLabel: 'Soft Knee + High Arch', motionLabel: '3s slow heel lower' },
    tempo_single_leg_rdl: { arch: 'single_leg_hinge', prop: 'mat' },
    step_ups_low: { arch: 'squat_sit', prop: 'step', motionLabel: 'Control slow 3s step-down' },
    split_squat_static: { arch: 'squat_sit', prop: 'mat', motionLabel: 'Drop straight down softly' },
    side_lying_hip_abduction: { arch: 'side_lying', prop: 'mat' },
    ankle_weight_marches: { arch: 'standing_single_leg', prop: 'wall', motionLabel: 'Slow knee march · ribs quiet' },
    short_arc_quad: { arch: 'seated_feet_ankles', prop: 'mat', softLabel: 'Stop 10° Shy of Lockout', motionLabel: 'Controlled knee lift' },
    prone_hamstring_curl: { arch: 'plank_prone', prop: 'mat', motionLabel: 'Draw heel slowly toward glute' },

    // Proprioception
    hyperextension_catch: { arch: 'standing_single_leg', prop: 'wall', softLabel: 'Find 5% Soft Stop', motionLabel: 'Map true straight edge' },
    joint_position_matching: { arch: 'standing_single_leg', prop: 'mat', motionLabel: 'Match angles with eyes closed' },
    clock_reaches: { arch: 'standing_single_leg', prop: 'mat', motionLabel: 'Tap 12 · 3 · 6 · 9 softly' },
    wall_ball_circles: { arch: 'wall_press', prop: 'wall', motionLabel: 'Draw slow circles on wall' },
    arm_position_matching: { arch: 'seated_scapular', prop: 'chair', motionLabel: 'Sense matching arm height' },
    channeling_undercurrents: { arch: 'standing_sway_carry', prop: 'mat', motionLabel: 'Sway heel → toe → side' },
    painting_icosahedron: { arch: 'standing_sway_carry', prop: 'mat', motionLabel: 'Trace corners of kinesphere' },
    resistance_band_roadblock: { arch: 'standing_band_press', prop: 'band', motionLabel: 'Push gently into band edge' },
    stability_ball_foot_lift: { arch: 'seated_feet_ankles', prop: 'ball', motionLabel: 'Hover 1 foot · pelvis quiet' },
    tandem_walk_balance: { arch: 'standing_single_leg', prop: 'mat', motionLabel: 'Heel-to-toe · calm gaze' },
    quadruped_wobble_hand: { arch: 'quadruped_core', prop: 'mat', motionLabel: 'Micro-stabilize on cushion' },

    // Recovery
    vagal_prolonged_exhale: { arch: 'supine_vagal_breath', prop: 'mat' },
    iap_piston_mapping: { arch: 'supine_vagal_breath', prop: 'mat', motionLabel: '360° ribs & pelvic floor sync' },
    somatic_x_stretch: { arch: 'supine_vagal_breath', prop: 'mat', motionLabel: 'Diagonal gentle floor reach' },
    yoga_block_iso_squeeze: { arch: 'supine_bridge', prop: 'mat', motionLabel: 'Gentle 30% inner-thigh press' },
    thoracic_roller_ext: { arch: 'supine_vagal_breath', prop: 'roller', motionLabel: 'Supported mid-back open' },
    tennis_ball_foot_release: { arch: 'seated_feet_ankles', prop: 'chair', motionLabel: 'Slow melt along foot arch' },
    recumbent_heel_slides: { arch: 'supine_dead_bug', prop: 'mat', motionLabel: 'Glide heel smoothly along mat' },

    // Zero-Gear / Desk Snacks
    office_short_foot: { arch: 'seated_feet_ankles', prop: 'chair', motionLabel: 'Dome arch without curling toes' },
    office_chair_hover: { arch: 'squat_sit', prop: 'chair', motionLabel: 'Hover 2 inches off seat' },
    office_deep_neck_nod: { arch: 'seated_scapular', prop: 'chair', softLabel: 'Tall Skull · Tiny Nod', motionLabel: '10% gentle chin nod' },
    office_ribcage_spiral: { arch: 'seated_spiral', prop: 'chair' },
    office_hand_knee_press: { arch: 'seated_spiral', prop: 'chair', motionLabel: 'Isometric palm-to-knee press' },
    office_panoramic_sigh: { arch: 'seated_spiral', prop: 'chair', softLabel: 'Soft Wide Gaze', motionLabel: 'Double inhale · long sigh' },
    office_fingertip_press: { arch: 'seated_desk_hands', prop: 'desk', motionLabel: 'Press fingertips into round O' },
    office_armrest_w_glide: { arch: 'seated_scapular', prop: 'chair', motionLabel: 'Press down · float W glide' },
    office_heel_toe_pumps: { arch: 'seated_feet_ankles', prop: 'chair', motionLabel: 'Alternate heel & toe pumps' },
    office_desk_hinge: { arch: 'desk_hinge', prop: 'desk' }
  };

  function resolveConfig(ex) {
    if (!ex) return { ...ARCHETYPES.desk_hinge, prop: 'desk' };
    const mapped = EXERCISE_MAP[ex.id];
    if (mapped && ARCHETYPES[mapped.arch]) {
      return { ...ARCHETYPES[mapped.arch], ...mapped };
    }
    // Smart fallback for custom moves
    if (ex.posture === 'floor') {
      if (ex.pacerMode === 'breath') return ARCHETYPES.supine_vagal_breath;
      if (ex.bucket === 'core') return ARCHETYPES.supine_dead_bug;
      return ARCHETYPES.supine_bridge;
    }
    if (ex.posture === 'kneeling') return ARCHETYPES.quadruped_core;
    if (ex.posture === 'seated') {
      return ex.bucket === 'core' ? ARCHETYPES.seated_spiral : ARCHETYPES.seated_scapular;
    }
    if (ex.bucket === 'shoulders') return ARCHETYPES.wall_press;
    if (ex.bucket === 'lower') return ARCHETYPES.desk_hinge;
    return ARCHETYPES.standing_sway_carry;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }
  function lerpPt(p1, p2, t) {
    return [+(lerp(p1[0], p2[0], t)).toFixed(1), +(lerp(p1[1], p2[1], t)).toFixed(1)];
  }
  function ease(t) {
    const c = Math.max(0, Math.min(1, t));
    return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
  }
  function esc(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function renderPropSvg(prop) {
    const stroke = 'var(--gold-foil)';
    if (prop === 'desk') {
      return `
        <g stroke="${stroke}" stroke-opacity="0.34" stroke-width="1.4" fill="none" stroke-linecap="round">
          <line x1="286" y1="118" x2="362" y2="118" />
          <line x1="340" y1="118" x2="340" y2="242" />
          <line x1="324" y1="242" x2="356" y2="242" />
        </g>`;
    }
    if (prop === 'wall') {
      return `
        <g stroke="${stroke}" stroke-opacity="0.36" stroke-width="1.5" fill="none" stroke-linecap="round">
          <line x1="322" y1="26" x2="322" y2="242" />
          <line x1="322" y1="48" x2="332" y2="38" stroke-opacity="0.18" />
          <line x1="322" y1="88" x2="332" y2="78" stroke-opacity="0.18" />
          <line x1="322" y1="128" x2="332" y2="118" stroke-opacity="0.18" />
          <line x1="322" y1="168" x2="332" y2="158" stroke-opacity="0.18" />
          <line x1="322" y1="208" x2="332" y2="198" stroke-opacity="0.18" />
        </g>`;
    }
    if (prop === 'chair') {
      return `
        <g stroke="${stroke}" stroke-opacity="0.32" stroke-width="1.4" fill="none" stroke-linecap="round">
          <line x1="186" y1="158" x2="254" y2="158" />
          <line x1="188" y1="90" x2="188" y2="242" />
          <line x1="248" y1="158" x2="248" y2="242" />
        </g>`;
    }
    if (prop === 'trx') {
      return `
        <g stroke="${stroke}" stroke-opacity="0.38" stroke-width="1.4" fill="none" stroke-linecap="round">
          <circle cx="344" cy="24" r="3" fill="${stroke}" fill-opacity="0.4" />
          <line x1="344" y1="24" x2="296" y2="84" stroke-dasharray="4 2" />
          <line x1="344" y1="24" x2="288" y2="88" stroke-opacity="0.24" />
        </g>`;
    }
    if (prop === 'band') {
      return `
        <g stroke="var(--sage-c)" stroke-opacity="0.45" stroke-width="1.5" fill="none" stroke-linecap="round">
          <line x1="118" y1="26" x2="118" y2="242" stroke="${stroke}" stroke-opacity="0.25" />
          <line x1="118" y1="96" x2="278" y2="96" stroke-dasharray="5 3" />
        </g>`;
    }
    if (prop === 'ball') {
      return `
        <g stroke="${stroke}" stroke-opacity="0.3" stroke-width="1.4" fill="${stroke}" fill-opacity="0.05">
          <circle cx="294" cy="206" r="34" />
        </g>`;
    }
    if (prop === 'roller') {
      return `
        <g stroke="var(--sage-c)" stroke-opacity="0.55" stroke-width="1.5" fill="var(--sage-c)" fill-opacity="0.12">
          <circle cx="200" cy="232" r="10" />
        </g>`;
    }
    if (prop === 'step') {
      return `
        <g stroke="${stroke}" stroke-opacity="0.34" stroke-width="1.4" fill="${stroke}" fill-opacity="0.06">
          <rect x="206" y="218" width="76" height="24" rx="3" />
        </g>`;
    }
    // Default clean studio mat horizon
    return `<line x1="92" y1="240" x2="412" y2="240" stroke="var(--sage-c)" stroke-opacity="0.32" stroke-width="2.5" stroke-linecap="round" />`;
  }

  function buildPoseParts(pose, isGhost) {
    const stroke = 'var(--gold-foil)';
    const op = isGhost ? '0.18' : '1';
    const dash = isGhost ? 'stroke-dasharray="4 4"' : '';
    const sw = isGhost ? '1.4' : '2.3';

    const hip = pose.hip;
    const sh = pose.shoulder;
    const rib = [(hip[0] + sh[0]) / 2, (hip[1] + sh[1]) / 2];
    const ribAngle = (Math.atan2(sh[1] - hip[1], sh[0] - hip[0]) * 180) / Math.PI + 90;
    const neck = [lerp(sh[0], pose.head[0], 0.55), lerp(sh[1], pose.head[1], 0.55)];

    const leg2 =
      pose.knee2 && pose.ankle2
        ? `<path d="M ${hip[0]} ${hip[1]} L ${pose.knee2[0]} ${pose.knee2[1]} L ${pose.ankle2[0]} ${pose.ankle2[1]}" stroke="${stroke}" stroke-opacity="${isGhost ? '0.14' : '0.48'}" stroke-width="${isGhost ? '1.2' : '2'}" ${dash} />`
        : '';

    const nodes = isGhost
      ? ''
      : `
        <circle cx="${sh[0]}" cy="${sh[1]}" r="3.3" fill="var(--bg-obsidian)" stroke="var(--gold-foil)" stroke-width="1.6" />
        <circle cx="${hip[0]}" cy="${hip[1]}" r="3.7" fill="var(--bg-obsidian)" stroke="var(--sage-c)" stroke-width="1.8" />
        <circle cx="${pose.knee[0]}" cy="${pose.knee[1]}" r="3.8" fill="var(--bg-obsidian)" stroke="var(--sage-c)" stroke-width="1.8" />
        <circle cx="${pose.ankle[0]}" cy="${pose.ankle[1]}" r="3.0" fill="var(--bg-obsidian)" stroke="var(--gold-foil)" stroke-width="1.5" />
        <circle cx="${pose.elbow[0]}" cy="${pose.elbow[1]}" r="3.0" fill="var(--bg-obsidian)" stroke="var(--gold-foil)" stroke-width="1.5" />
      `;

    const torsoOvals = isGhost
      ? ''
      : `
        <ellipse cx="${hip[0]}" cy="${hip[1]}" rx="9.5" ry="6.5" transform="rotate(${(ribAngle * 0.65).toFixed(1)} ${hip[0]} ${hip[1]})" fill="var(--gold-foil)" fill-opacity="0.1" stroke="var(--gold-foil)" stroke-width="1.5" />
        <ellipse cx="${rib[0]}" cy="${rib[1]}" rx="11.5" ry="17" transform="rotate(${ribAngle.toFixed(1)} ${rib[0]} ${rib[1]})" fill="var(--gold-foil)" fill-opacity="0.08" stroke="var(--gold-foil)" stroke-width="1.5" />
      `;

    return `
      <g fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="${op}">
        ${leg2}
        <path d="M ${hip[0]} ${hip[1]} L ${pose.knee[0]} ${pose.knee[1]} L ${pose.ankle[0]} ${pose.ankle[1]}" stroke="${stroke}" stroke-width="${sw}" ${dash} />
        ${torsoOvals}
        <path d="M ${hip[0]} ${hip[1]} L ${sh[0]} ${sh[1]} L ${neck[0]} ${neck[1]}" stroke="${stroke}" stroke-width="${sw}" ${dash} />
        <circle cx="${pose.head[0]}" cy="${pose.head[1]}" r="10.5" fill="${isGhost ? 'none' : 'var(--gold-foil)'}" fill-opacity="0.09" stroke="${stroke}" stroke-width="${isGhost ? '1.4' : '1.9'}" ${dash} />
        <path d="M ${sh[0]} ${sh[1]} L ${pose.elbow[0]} ${pose.elbow[1]} L ${pose.hand[0]} ${pose.hand[1]}" stroke="${stroke}" stroke-width="${isGhost ? '1.3' : '2.0'}" ${dash} />
        ${nodes}
      </g>`;
  }

  function interpolatePose(cfg, rawT) {
    const t = ease(rawT);
    const s = cfg.start;
    const e = cfg.target;
    const out = {
      head: lerpPt(s.head, e.head, t),
      shoulder: lerpPt(s.shoulder, e.shoulder, t),
      hip: lerpPt(s.hip, e.hip, t),
      knee: lerpPt(s.knee, e.knee, t),
      ankle: lerpPt(s.ankle, e.ankle, t),
      elbow: lerpPt(s.elbow, e.elbow, t),
      hand: lerpPt(s.hand, e.hand, t)
    };
    if (s.knee2 && e.knee2) out.knee2 = lerpPt(s.knee2, e.knee2, t);
    if (s.ankle2 && e.ankle2) out.ankle2 = lerpPt(s.ankle2, e.ankle2, t);
    return out;
  }

  function buildDiagramSvg(ex, t = 0.5, breathBoost = 0.5) {
    const cfg = resolveConfig(ex);
    const pose = interpolatePose(cfg, t);
    const softPt = pose[cfg.softJoint] || pose.knee;
    const rib = [(pose.hip[0] + pose.shoulder[0]) / 2, (pose.hip[1] + pose.shoulder[1]) / 2];
    const ribAngle =
      (Math.atan2(pose.shoulder[1] - pose.hip[1], pose.shoulder[0] - pose.hip[0]) * 180) / Math.PI + 90;
    const bScale = 1 + Math.max(0, Math.min(1, breathBoost)) * 0.24;

    const uid = 'tq_' + Math.random().toString(36).slice(2, 7);

    return `
      <svg class="somatic-svg" viewBox="0 0 ${VIEW_W} ${VIEW_H}" role="img" aria-label="Gold-line somatic posture diagram for ${esc(ex?.name || 'movement')}">
        <defs>
          <radialGradient id="${uid}_bg" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="var(--violet-c)" stop-opacity="0.24" />
            <stop offset="100%" stop-color="var(--violet-c)" stop-opacity="0" />
          </radialGradient>
          <marker id="${uid}_arr" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 1 1 L 9 5 L 1 9 z" fill="var(--sage-c)" />
          </marker>
        </defs>

        <!-- Studio Horizon -->
        <line x1="24" y1="242" x2="516" y2="242" stroke="var(--gold-foil)" stroke-opacity="0.22" stroke-width="1" />
        ${renderPropSvg(cfg.prop)}

        <!-- Ghost Start Posture -->
        ${buildPoseParts(cfg.start, true)}

        <!-- Motion Path Cue -->
        ${cfg.motionArrow ? `<path d="${cfg.motionArrow}" fill="none" stroke="var(--sage-c)" stroke-width="1.5" stroke-dasharray="3 3" marker-end="url(#${uid}_arr)" />` : ''}

        <!-- 360° Ribcage Breath Expansion Aura -->
        <g>
          <ellipse cx="${rib[0]}" cy="${rib[1]}" rx="${(21 * bScale).toFixed(1)}" ry="${(14 * bScale).toFixed(1)}" transform="rotate(${ribAngle.toFixed(1)} ${rib[0]} ${rib[1]})" fill="url(#${uid}_bg)" />
          <ellipse cx="${rib[0]}" cy="${rib[1]}" rx="${(19 * bScale).toFixed(1)}" ry="${(12 * bScale).toFixed(1)}" transform="rotate(${ribAngle.toFixed(1)} ${rib[0]} ${rib[1]})" fill="none" stroke="var(--violet-c)" stroke-opacity="0.58" stroke-width="1.25" stroke-dasharray="3 3" />
        </g>

        <!-- Soft-Joint Alignment Halo -->
        <circle cx="${softPt[0]}" cy="${softPt[1]}" r="14" fill="var(--sage-c)" fill-opacity="0.14" stroke="var(--sage-c)" stroke-opacity="0.72" stroke-width="1.35" stroke-dasharray="4 3" />

        <!-- Active Gold-Line Figure with Geometric Joint Nodes -->
        ${buildPoseParts(pose, false)}

        <!-- Editorial Callout Labels (Clean, Zero Overlap) -->
        <g font-size="12" font-family="Plus Jakarta Sans, system-ui, sans-serif">
          <text x="26" y="34" fill="var(--violet-c)" font-weight="600">${esc(cfg.breathLabel)}</text>
          <text x="26" y="50" fill="var(--ink-secondary)" fill-opacity="0.82">${esc(cfg.breathSub)}</text>

          <text x="514" y="34" fill="var(--sage-c)" font-weight="600" text-anchor="end">${esc(cfg.softLabel)}</text>
          <text x="514" y="50" fill="var(--ink-secondary)" fill-opacity="0.82" text-anchor="end">${esc(cfg.softSub)}</text>

          <text x="514" y="226" fill="var(--gold-foil)" font-weight="600" text-anchor="end">${esc(cfg.motionLabel)}</text>
        </g>
      </svg>`;
  }

  /* ------------------------------------------------------------------------
     ANIMATED CONTROLLER FOR ANY CONTAINER
     Runs smoothly at ~30fps using requestAnimationFrame; clean destroy() hook
     ------------------------------------------------------------------------ */
  function createController(containerEl, ex, opts = {}) {
    let rafId = null;
    let playing = opts.autoplay !== false;
    let manualT = null;
    let startTs = performance.now();

    const tCfg = ex?.tempo || {};
    const upMs = ((tCfg.up || tCfg.inhale || 2.5) * 1000);
    const holdMs = ((tCfg.hold || 1) * 1000);
    const downMs = ((tCfg.down || tCfg.exhale || 3.5) * 1000);
    const cycleMs = Math.max(3600, upMs + holdMs + downMs);
    const downFirst = ex?.phaseOrder === 'down-hold-up';

    function draw(t, breath) {
      if (!containerEl) return;
      containerEl.innerHTML = buildDiagramSvg(ex, t, breath);
    }

    function step(now) {
      if (playing && manualT === null) {
        const elap = (now - startTs) % cycleMs;
        let t = 0;
        let breath = 0.3;
        if (downFirst) {
          if (elap < downMs) {
            t = elap / downMs;
            breath = t;
          } else if (elap < downMs + holdMs) {
            t = 1;
            breath = 1;
          } else {
            t = 1 - (elap - downMs - holdMs) / upMs;
            breath = t * 0.4;
          }
        } else {
          if (elap < upMs) {
            t = elap / upMs;
            breath = t;
          } else if (elap < upMs + holdMs) {
            t = 1;
            breath = 1;
          } else {
            t = 1 - (elap - upMs - holdMs) / downMs;
            breath = t * 0.4;
          }
        }
        draw(t, breath);
      }
      if (playing) {
        rafId = requestAnimationFrame(step);
      }
    }

    // Initial render
    draw(0.15, 0.3);
    if (playing) rafId = requestAnimationFrame(step);

    return {
      setPlaying(val) {
        playing = !!val;
        manualT = null;
        if (playing) {
          startTs = performance.now();
          if (!rafId) rafId = requestAnimationFrame(step);
        } else if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      },
      isPlaying() {
        return playing;
      },
      setPose(t) {
        playing = false;
        manualT = t;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        draw(t, t);
      },
      destroy() {
        playing = false;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      }
    };
  }

  /* ------------------------------------------------------------------------
     OPTIONAL VIDEO URL / YOUTUBE PARSER (For Progressive Video Upgrades)
     ------------------------------------------------------------------------ */
  function parseMedia(ex) {
    if (!ex) return null;
    if (ex.youtubeId) {
      return { type: 'youtube', id: ex.youtubeId };
    }
    const url = (ex.videoUrl || '').trim();
    if (!url) return null;
    const ytMatch = url.match(
      /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
    );
    if (ytMatch) {
      return { type: 'youtube', id: ytMatch[1] };
    }
    return { type: 'video', url };
  }

  return {
    resolveConfig,
    buildDiagramSvg,
    createController,
    parseMedia
  };
})();
