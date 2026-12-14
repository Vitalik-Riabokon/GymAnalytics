declare module 'vanta/dist/vanta.cells.min' {
  const VantaCells: (options: Record<string, unknown>) => {
    destroy?: () => void;
    resize?: () => void;
  };

  export default VantaCells;
}

declare module 'vanta/dist/vanta.waves.min' {
  const VantaWaves: (options: Record<string, unknown>) => {
    destroy?: () => void;
    resize?: () => void;
  };

  export default VantaWaves;
}
