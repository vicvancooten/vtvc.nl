/// <reference types="@cloudflare/vitest-plugin/types" />

declare module '*/content/profile.yaml' {
  const profile: import('./profile.ts').Profile;
  export default profile;
}

// Secrets of the Worker in Cloudflare (.env.example). Not declared in cloudflare.config.ts, because a
// preview is deployed without them.
declare namespace Cloudflare {
  interface Env {
    SPOTIFY_CLIENT_ID?: string;
    SPOTIFY_CLIENT_SECRET?: string;
    SPOTIFY_ACCOUNT_ID?: string;
  }
}

declare module '*.wasm' {
  const module: WebAssembly.Module;
  export default module;
}

declare module 'virtual:connect' {
  export const connect: import('./connect/types.ts').Connect;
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
