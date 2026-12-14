export interface Bio {
  name: string;
  number: number;
  pos: string;
  rating: number;
  pace: number;
  shot: number;
  pass: number;
  dribble: number;
  defense: number;
  physical: number;
  seed: number;
  age: number;
  potential: number;
  foot: "L" | "R";
}
export interface Club {
  name: string;
  code: string;
  colors: [string, string, string];
  squad: Bio[];
  stadium: number;
  formation: string;
}
export interface Tactics {
  formation: string;
  width: number;
  height: number;
  press: number;
  tempo: number;
} // 0..100
export interface Config {
  teams: [Club, Club];
  tactics: [Tactics, Tactics];
  half: number; // seconds per half
  difficulty: number; // 0..6
  weather: "day" | "sunset" | "night" | "rain";
  stadium: number;
  knockout: boolean;
  seed: number;
  locked?: number; // home player index
  assist?: "auto" | "semi" | "manual";
  series?: boolean;
  training?: "penalty" | "free" | "attack";
}
export type Kick =
  | "pass"
  | "through"
  | "cross"
  | "shoot"
  | "chip"
  | "curve"
  | "power";
export interface Input {
  x: number;
  z: number;
  sprint?: boolean;
  shield?: boolean;
  kick?: Kick;
  power?: number; //0..1. kick is one frame on release
  switch?: boolean;
  switchX?: number;
  switchZ?: number;
  tackle?: boolean;
  slide?: boolean;
  press?: boolean;
  rush?: boolean;
  skill?: boolean;
  run?: boolean;
}
export interface Player {
  id: number;
  team: number;
  i: number;
  bio: Bio;
  x: number;
  z: number;
  vx: number;
  vz: number;
  angle: number; // atan2(vx,vz)
  stamina: number; // 0..1
  action: string;
  progress: number;
  yellow: number;
  red: boolean;
}
export interface Ball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
}
export interface Stats {
  shots: number;
  onTarget: number;
  passes: number;
  completed: number;
  saves: number;
  possession: number;
  corners: number;
  fouls: number;
  offsides: number;
}
export interface Result {
  score: number[];
  pens: number[];
  stats: Stats[];
  goals: number[]; // by player id
  readonly achievements: string[];
}
export type Mode = "collection" | "coach" | "career" | "cup";
export type Fixture = {
  teams: [Club, Club];
  knockout: boolean;
  locked?: number;
};
