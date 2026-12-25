/// <reference types="@cloudflare/vitest-plugin/types" />

declare module '*/content/profile.yaml' {
  const profile: import('./profile.ts').Profile;
  export default profile;
}

declare module 'virtual:signals' {
  export const signalsFor: import('./signals/types.ts').SignalsFor;
}

declare module 'virtual:vtvc/cv' {
  const cv: import('./cv/content.ts').Cv;
  export default cv;
}

declare module 'virtual:vtvc/cv-published' {
  const published: boolean;
  export default published;
}

declare module '*&format=jpg' {
  const src: string;
  export default src;
}

declare module '*&as=picture' {
  const picture: {
    sources: Record<string, string>;
    img: { src: string; w: number; h: number };
  };
  export default picture;
}
