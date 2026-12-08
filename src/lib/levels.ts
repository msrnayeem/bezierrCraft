import type { LevelDef } from "../types";
import { circleAnchors, mirrorNode, node } from "./bezierMath";

export const LEVELS: LevelDef[] = [
  // Tier 1: Fundamentals
  {
    id: 1,
    tier: 1,
    tierName: "Fundamentals",
    name: "Straight Line",
    desc: "Place two anchor nodes along the guide to draw a crisp horizontal segment.",
    closed: false,
    parNodes: 2,
    anchors: [node(200, 250), node(600, 250)]
  },
  {
    id: 2,
    tier: 1,
    tierName: "Fundamentals",
    name: "Sharp Triangle",
    desc: "Place three corner vertices and click the emerald starting node to close the loop.",
    closed: true,
    parNodes: 3,
    anchors: [node(400, 105), node(570, 385), node(230, 385)]
  },
  {
    id: 3,
    tier: 1,
    tierName: "Fundamentals",
    name: "Right-Angle Steps",
    desc: "Hold Shift while placing nodes to snap orthogonal 90-degree segments.",
    closed: false,
    parNodes: 6,
    anchors: [
      node(160, 380),
      node(280, 380),
      node(280, 270),
      node(430, 270),
      node(430, 160),
      node(610, 160)
    ]
  },
  {
    id: 4,
    tier: 1,
    tierName: "Fundamentals",
    name: "Smooth Arch",
    desc: "Click and drag at the apex to pull horizontal symmetric handles.",
    closed: false,
    parNodes: 3,
    anchors: [
      node(180, 360, 180, 360, 180, 230),
      mirrorNode(400, 140, 515, 140),
      node(620, 360, 620, 230, 620, 360)
    ]
  },
  {
    id: 5,
    tier: 1,
    tierName: "Fundamentals",
    name: "Perfect Circle",
    desc: "Four balanced cardinal anchors create a mathematically round Bezier circle.",
    closed: true,
    parNodes: 4,
    anchors: circleAnchors(400, 250, 145)
  },

  // Tier 2: Symmetry & Cusps
  {
    id: 6,
    tier: 2,
    tierName: "Symmetry & Cusps",
    name: "Teardrop",
    desc: "Hold Alt + Drag at the top apex to break handle symmetry into a crisp cusp.",
    closed: true,
    parNodes: 4,
    anchors: [
      node(400, 80, 365, 155, 435, 155, true),
      node(520, 290, 520, 215, 520, 365),
      mirrorNode(400, 415, 330, 415),
      node(280, 290, 280, 365, 280, 215)
    ]
  },
  {
    id: 7,
    tier: 2,
    tierName: "Symmetry & Cusps",
    name: "Heart",
    desc: "Break handles with Alt + Drag at both the upper cleft and the lower point.",
    closed: true,
    parNodes: 4,
    anchors: [
      node(400, 175, 355, 95, 445, 95, true),
      node(565, 215, 565, 115, 550, 315),
      node(400, 420, 465, 370, 335, 370, true),
      node(235, 215, 250, 315, 235, 115)
    ]
  },
  {
    id: 8,
    tier: 2,
    tierName: "Symmetry & Cusps",
    name: "Crescent Moon",
    desc: "Two sharp horn cusps bridged by contrasting outer and inner arcs.",
    closed: true,
    parNodes: 4,
    anchors: [
      node(485, 85, 325, 75, 400, 130, true),
      node(395, 250, 395, 180, 395, 320),
      node(485, 415, 400, 370, 325, 425, true),
      node(250, 250, 250, 360, 250, 140)
    ]
  },
  {
    id: 9,
    tier: 2,
    tierName: "Symmetry & Cusps",
    name: "S-Wave",
    desc: "Balance opposing inflection handles across a continuous three-node wave.",
    closed: false,
    parNodes: 3,
    anchors: [
      node(180, 250, 180, 250, 220, 95),
      mirrorNode(400, 250, 445, 395),
      node(620, 250, 580, 405, 620, 250)
    ]
  },
  {
    id: 10,
    tier: 2,
    tierName: "Symmetry & Cusps",
    name: "Tilted Leaf",
    desc: "Two diagonally opposed cusps with sweeping botanical tension.",
    closed: true,
    parNodes: 2,
    anchors: [
      node(240, 385, 260, 215, 430, 375, true),
      node(560, 115, 540, 285, 370, 125, true)
    ]
  },

  // Tier 3: Precision Icons
  {
    id: 11,
    tier: 3,
    tierName: "Precision Icons",
    name: "Heraldic Shield",
    desc: "Pair sculpted crest corners with a smoothly tapered lower shield point.",
    closed: true,
    parNodes: 6,
    anchors: [
      node(255, 115, 255, 115, 350, 130, true),
      node(400, 95, 370, 115, 430, 115, true),
      node(545, 115, 450, 130, 545, 225, true),
      node(510, 315, 545, 265, 465, 375),
      node(400, 425, 435, 405, 365, 405, true),
      node(290, 315, 335, 375, 255, 265)
    ]
  },
  {
    id: 12,
    tier: 3,
    tierName: "Precision Icons",
    name: "Hourglass Vase",
    desc: "Flat rim and base joined through symmetric pinched waist curves.",
    closed: true,
    parNodes: 6,
    anchors: [
      node(300, 100),
      node(500, 100, 500, 100, 495, 175, true),
      node(435, 250, 435, 195, 435, 305),
      node(505, 400, 500, 325, 505, 400, true),
      node(295, 400, 295, 400, 300, 325, true),
      node(365, 250, 365, 305, 365, 195)
    ]
  },
  {
    id: 13,
    tier: 3,
    tierName: "Precision Icons",
    name: "Classic Coupe",
    desc: "A clean cocktail coupe silhouette with a narrow tapered stem.",
    closed: true,
    parNodes: 6,
    anchors: [
      node(255, 130, 255, 130, 260, 235, true),
      node(385, 265, 315, 265, 385, 325, true),
      node(385, 395, 385, 360, 315, 405, true),
      node(415, 395, 485, 405, 415, 360, true),
      node(415, 265, 415, 325, 485, 265, true),
      node(545, 130, 540, 235, 545, 130, true)
    ]
  },
  {
    id: 14,
    tier: 3,
    tierName: "Precision Icons",
    name: "Cumulus Cloud",
    desc: "Flat baseline supporting four overlapping billow curves.",
    closed: true,
    parNodes: 6,
    anchors: [
      node(230, 355, 165, 355, 230, 355, true),
      node(195, 265, 160, 310, 215, 215),
      node(310, 195, 255, 185, 335, 130, true),
      node(465, 165, 415, 105, 520, 155, true),
      node(585, 255, 562, 202, 608, 308),
      node(565, 355, 610, 355, 565, 355, true)
    ]
  },
  {
    id: 15,
    tier: 3,
    tierName: "Precision Icons",
    name: "Swept Dart",
    desc: "Aerodynamic delta profile with a subtly scooped tail notch.",
    closed: true,
    parNodes: 4,
    anchors: [
      node(400, 85, 365, 185, 435, 185, true),
      node(590, 395, 535, 300, 505, 355, true),
      node(400, 325, 445, 325, 355, 325, true),
      node(210, 395, 295, 355, 265, 300, true)
    ]
  },

  // Tier 4: Master Vectorist
  {
    id: 16,
    tier: 4,
    tierName: "Master Vectorist",
    name: "Keyhole Crest",
    desc: "Circular upper head transitioning cleanly into flared keyhole shoulders.",
    closed: true,
    parNodes: 7,
    anchors: [
      mirrorNode(400, 95, 470, 95),
      node(495, 190, 495, 135, 465, 240, true),
      node(450, 255, 460, 245, 450, 255, true),
      node(485, 405),
      node(315, 405),
      node(350, 255, 350, 255, 340, 245, true),
      node(305, 190, 335, 240, 305, 135, true)
    ]
  },
  {
    id: 17,
    tier: 4,
    tierName: "Master Vectorist",
    name: "Space Rocket",
    desc: "Ogive nose cone, curved fuselage, and twin swept stabilizer fins.",
    closed: true,
    parNodes: 8,
    anchors: [
      node(400, 75, 360, 135, 440, 135, true),
      node(460, 245, 465, 180, 515, 295, true),
      node(510, 385, 520, 335, 480, 365, true),
      node(445, 355, 465, 365, 435, 395, true),
      node(425, 395, 425, 395, 375, 395, true),
      node(355, 355, 365, 395, 335, 365, true),
      node(290, 385, 320, 365, 280, 335, true),
      node(340, 245, 285, 295, 335, 180, true)
    ]
  },
  {
    id: 18,
    tier: 4,
    tierName: "Master Vectorist",
    name: "Royal Crown",
    desc: "Three sculpted peaks rising from a softly arched diadem base.",
    closed: true,
    parNodes: 7,
    anchors: [
      node(215, 180, 225, 275, 265, 255, true),
      node(315, 265, 290, 270, 345, 220, true),
      node(400, 120, 370, 175, 430, 175, true),
      node(485, 265, 455, 220, 510, 270, true),
      node(585, 180, 535, 255, 575, 275, true),
      node(545, 380, 555, 335, 465, 395, true),
      node(255, 380, 335, 395, 245, 335, true)
    ]
  },
  {
    id: 19,
    tier: 4,
    tierName: "Master Vectorist",
    name: "Monarch Wing",
    desc: "Organic asymmetric wing profile with scalloped outer sweep.",
    closed: true,
    parNodes: 6,
    anchors: [
      node(230, 275, 210, 165, 235, 345, true),
      node(385, 105, 275, 95, 495, 90),
      node(605, 175, 595, 115, 615, 235),
      node(505, 295, 555, 275, 535, 355, true),
      node(425, 405, 485, 395, 355, 415),
      node(295, 355, 330, 385, 260, 325)
    ]
  },
  {
    id: 20,
    tier: 4,
    tierName: "Master Vectorist",
    name: "Navigator Hook",
    desc: "Precision hook curvature with tightly balanced handle tension.",
    closed: true,
    parNodes: 7,
    anchors: [
      mirrorNode(400, 90, 445, 90),
      node(445, 135, 445, 110, 425, 160, true),
      node(425, 295, 425, 220, 425, 355),
      node(525, 315, 485, 365, 555, 255),
      node(520, 215, 555, 230, 565, 305, true),
      node(415, 415, 515, 415, 320, 415),
      node(355, 135, 355, 285, 355, 110, true)
    ]
  },

  // Tier 5: Grandmaster (Hard)
  {
    id: 21,
    tier: 5,
    tierName: "Grandmaster (Hard)",
    name: "Treble Wave",
    desc: "Alternate broad rounded crests with razor-sharp broken cusp valleys.",
    closed: false,
    parNodes: 7,
    anchors: [
      node(115, 325, 115, 325, 145, 165),
      mirrorNode(215, 130, 265, 130),
      node(305, 335, 290, 240, 325, 225, true),
      mirrorNode(405, 115, 460, 115),
      node(500, 355, 485, 250, 525, 260, true),
      mirrorNode(595, 155, 645, 155),
      node(685, 315, 665, 225, 685, 315)
    ]
  },
  {
    id: 22,
    tier: 5,
    tierName: "Grandmaster (Hard)",
    name: "Anchor Crest",
    desc: "Loop tight crossbar arms and twin barbed flukes around a narrow shaft.",
    closed: true,
    parNodes: 10,
    anchors: [
      mirrorNode(400, 80, 440, 80),
      node(422, 152, 445, 118, 515, 152, true),
      node(422, 198, 515, 198, 422, 275, true),
      node(422, 340, 422, 285, 495, 345, true),
      node(575, 260, 545, 315, 560, 360, true),
      node(400, 430, 510, 425, 290, 425, true),
      node(225, 260, 240, 360, 255, 315, true),
      node(378, 340, 305, 345, 378, 285, true),
      node(378, 198, 378, 275, 285, 198, true),
      node(378, 152, 285, 152, 355, 118, true)
    ]
  },
  {
    id: 23,
    tier: 5,
    tierName: "Grandmaster (Hard)",
    name: "Flame Tongue",
    desc: "Control asymmetric fire flickers and tight double-cusp valleys.",
    closed: true,
    parNodes: 7,
    anchors: [
      node(410, 72, 345, 145, 475, 140, true),
      node(490, 225, 475, 175, 525, 185, true),
      node(550, 170, 540, 175, 580, 255, true),
      node(540, 350, 575, 305, 490, 415),
      mirrorNode(400, 428, 305, 428),
      node(255, 295, 245, 375, 275, 215),
      node(335, 185, 305, 225, 365, 145)
    ]
  },
  {
    id: 24,
    tier: 5,
    tierName: "Grandmaster (Hard)",
    name: "Violin Body",
    desc: "Carve crisp classical corner cusps around deeply pinched C-bouts.",
    closed: true,
    parNodes: 8,
    anchors: [
      mirrorNode(400, 75, 485, 75),
      node(535, 175, 540, 110, 520, 210, true),
      node(485, 240, 485, 215, 485, 270),
      node(560, 305, 525, 275, 575, 365, true),
      mirrorNode(400, 425, 275, 425),
      node(240, 305, 225, 365, 275, 275, true),
      node(315, 240, 315, 270, 315, 215),
      node(265, 175, 280, 210, 260, 110, true)
    ]
  },
  {
    id: 25,
    tier: 5,
    tierName: "Grandmaster (Hard)",
    name: "Swan Profile",
    desc: "Balance an S-curved neck, pointed beak, and sweeping tail silhouette.",
    closed: true,
    parNodes: 8,
    anchors: [
      node(210, 150, 245, 165, 238, 122, true),
      node(295, 110, 260, 105, 345, 115),
      node(335, 255, 365, 175, 365, 285, true),
      node(510, 225, 435, 225, 575, 235),
      node(615, 275, 600, 245, 575, 355, true),
      mirrorNode(435, 405, 325, 405),
      node(245, 320, 245, 385, 265, 245),
      node(290, 180, 305, 220, 268, 165, true)
    ]
  },
  {
    id: 26,
    tier: 5,
    tierName: "Grandmaster (Hard)",
    name: "Fleur-de-Lis",
    desc: "Sculpt ten tightly mirrored cusps across curling heraldic petals.",
    closed: true,
    parNodes: 10,
    anchors: [
      node(400, 72, 355, 145, 445, 145, true),
      node(435, 275, 465, 200, 485, 195, true),
      node(575, 205, 535, 150, 600, 265),
      node(465, 315, 545, 315, 505, 355, true),
      node(480, 400, 505, 375, 435, 395, true),
      node(400, 430, 425, 415, 375, 415, true),
      node(320, 400, 365, 395, 295, 375, true),
      node(335, 315, 295, 355, 255, 315, true),
      node(225, 205, 200, 265, 265, 150),
      node(365, 275, 315, 195, 335, 200, true)
    ]
  },
  {
    id: 27,
    tier: 5,
    tierName: "Grandmaster (Hard)",
    name: "Nautilus Spiral",
    desc: "Scale handle lengths smoothly inward through a continuous logarithmic coil.",
    closed: false,
    parNodes: 8,
    anchors: [
      node(170, 260, 170, 260, 170, 130),
      mirrorNode(385, 80, 530, 80),
      mirrorNode(625, 250, 625, 370),
      mirrorNode(415, 420, 300, 420),
      mirrorNode(260, 270, 260, 190),
      mirrorNode(395, 155, 470, 155),
      mirrorNode(520, 255, 520, 315),
      node(410, 335, 465, 335, 410, 335)
    ]
  },
  {
    id: 28,
    tier: 5,
    tierName: "Grandmaster (Hard)",
    name: "Crescent Halberd",
    desc: "Pair a sweeping outer blade with barbed inner hooks and a central fang.",
    closed: true,
    parNodes: 8,
    anchors: [
      node(255, 85, 345, 115, 485, 90, true),
      node(605, 250, 605, 145, 605, 355),
      node(255, 415, 485, 410, 345, 385, true),
      node(390, 340, 355, 375, 455, 355, true),
      node(470, 290, 485, 325, 425, 275, true),
      node(365, 250, 415, 260, 415, 240, true),
      node(470, 210, 425, 225, 485, 175, true),
      node(390, 160, 455, 145, 355, 125, true)
    ]
  },
  {
    id: 29,
    tier: 5,
    tierName: "Grandmaster (Hard)",
    name: "Amphora Vessel",
    desc: "Combine flat classical rim and foot lines with opposing S-curve swells.",
    closed: true,
    parNodes: 10,
    anchors: [
      node(325, 80, 325, 105, 325, 80, true),
      node(475, 80, 475, 80, 475, 105, true),
      node(440, 155, 440, 125, 440, 185),
      node(540, 245, 535, 190, 530, 305),
      node(435, 375, 465, 345, 465, 395, true),
      node(485, 420, 485, 405, 485, 420, true),
      node(315, 420, 315, 420, 315, 405, true),
      node(365, 375, 335, 395, 335, 345, true),
      node(260, 245, 270, 305, 265, 190),
      node(360, 155, 360, 185, 360, 125)
    ]
  },
  {
    id: 30,
    tier: 5,
    tierName: "Grandmaster (Hard)",
    name: "Phoenix Crest",
    desc: "Ultimate 12-node grandmaster emblem with scalloped wings and rising tail flame.",
    closed: true,
    parNodes: 12,
    anchors: [
      node(400, 75, 365, 130, 435, 130, true),
      node(455, 185, 445, 150, 520, 125, true),
      node(650, 145, 595, 95, 630, 205, true),
      node(550, 240, 595, 225, 610, 270, true),
      node(590, 315, 595, 290, 525, 325, true),
      node(465, 330, 500, 325, 470, 385, true),
      node(400, 430, 435, 400, 365, 400, true),
      node(335, 330, 330, 385, 300, 325, true),
      node(210, 315, 275, 325, 205, 290, true),
      node(250, 240, 190, 270, 205, 225, true),
      node(150, 145, 170, 205, 205, 95, true),
      node(345, 185, 280, 125, 355, 150, true)
    ]
  }
];
