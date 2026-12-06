// Motion graphics the creator can add from the Create tab. The server renders each one with
// HyperFrames into a transparent clip that sits on the Graphics layer like any other.

export interface MotionTemplate {
  id: 'hero' | 'counter' | 'title' | 'lower';
  name: string;
  about: string;
  textLabel: string;
  textHint: string;
  subLabel?: string;
  subHint?: string;
  /** Seconds, when the creator doesn't choose. */
  duration: number;
}

export const MOTION_TEMPLATES: MotionTemplate[] = [
  { id: 'hero', name: 'Hero word', about: 'One word or short phrase pops in big, then drifts closer.', textLabel: 'Word', textHint: 'e.g. compounding', subLabel: 'Line under it', subHint: 'optional', duration: 2.5 },
  { id: 'counter', name: 'Counter', about: 'A number counts up to its value. Keeps signs like ₹, % and Cr.', textLabel: 'Number', textHint: 'e.g. ₹50,00,000 or 72%', subLabel: 'Label', subHint: 'e.g. in 10 years', duration: 3 },
  { id: 'title', name: 'Title card', about: 'Two lines with an accent underline that wipes in.', textLabel: 'First line', textHint: 'e.g. 3 AI tools', subLabel: 'Second line', subHint: 'e.g. that save 10 hours', duration: 3 },
  { id: 'lower', name: 'Lower third', about: 'A name and a role slide in at the bottom.', textLabel: 'Name', textHint: 'e.g. Rahul Sharma', subLabel: 'Role', subHint: 'e.g. Founder, Fluxpedia', duration: 4 },
];

export interface MotionRequest {
  template: MotionTemplate['id'];
  text: string;
  sub?: string;
  /** Accent colour, 6-digit hex. */
  color?: string;
  aspect: string;
  duration?: number;
}

export const findMotion = (id: string) => MOTION_TEMPLATES.find((m) => m.id === id);
