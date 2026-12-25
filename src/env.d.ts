declare module '*/content/profile.yaml' {
  const profile: import('./profile.ts').Profile;
  export default profile;
}

declare module '*&as=picture' {
  const picture: {
    sources: Record<string, string>;
    img: { src: string; w: number; h: number };
  };
  export default picture;
}
