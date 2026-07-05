export interface WebGpuKernelSpec {
  id: string;
  name: string;
  inspiredBy: string;
  tagline: string;
}

export const WEBGPU_KERNELS: readonly WebGpuKernelSpec[] = [
  {
    id: 'curl-flow',
    name: 'Curl Flow',
    inspiredBy: 'Smoke, oceans, Jupiter',
    tagline: 'Dye fields folded by divergence-free curl noise, with pointer-born vortices that feel liquid instead of noisy.'
  },
  {
    id: 'reaction-diffusion',
    name: 'Reaction-Diffusion',
    inspiredBy: 'Coral, leopard spots, shells',
    tagline: 'A Gray–Scott chemical garden: activator, inhibitor, feed, kill, and luminous Turing ornament.'
  },
  {
    id: 'physarum',
    name: 'Physarum',
    inspiredBy: 'Slime mold networks',
    tagline: 'Tens of thousands of GPU agents smell their own luminous trail, reinforcing veins into an alien transport map.'
  },
  {
    id: 'dla',
    name: 'DLA',
    inspiredBy: 'Frost, crystals, lightning',
    tagline: 'Thousands of random walkers crystallize onto an atomic occupancy field: frost that branches like electricity.'
  },
  {
    id: 'hydraulic-erosion',
    name: 'Hydraulic Erosion',
    inspiredBy: 'Rivers, canyons',
    tagline: 'Rain falls, water carries sediment, ridges surrender into deltas and canyon scars.'
  },
  {
    id: 'voronoi-relaxation',
    name: 'Voronoi Relaxation',
    inspiredBy: 'Cells, dragonfly wings',
    tagline: 'A living cellular membrane: seeds repel, drift, and draw translucent power-diagram tissue.'
  },
  {
    id: 'thin-film-interference',
    name: 'Thin-Film Interference',
    inspiredBy: 'Soap bubbles, butterfly wings',
    tagline: 'RGB wavelengths interfere across a breathing nanofilm: soap, oil, wing scales, and impossible pearl light.'
  },
  {
    id: 'wave-interference',
    name: 'Wave Interference',
    inspiredBy: 'Water, cymatics',
    tagline: 'A field of coherent emitters draws standing nodes, caustics, and cymatic geometry in pure compute.'
  },
  {
    id: 'fractal-branching',
    name: 'Fractal Branching',
    inspiredBy: 'Trees, lungs, roots',
    tagline: 'Recursive vascular distance fields fork, taper, breathe, and glow like a cathedral of roots.'
  },
  {
    id: 'domain-coloring',
    name: 'Domain Coloring',
    inspiredBy: 'Complex analysis with natural color harmonics',
    tagline: 'Zeros, poles, logarithmic rings, and harmonic phase become a living mathematical mineral.'
  },
  {
    id: 'boids',
    name: 'Boids',
    inspiredBy: 'Birds, fish',
    tagline: 'A spatial-hashed GPU flock: alignment, cohesion, separation, wake trails, and murmuration-like phase waves.'
  },
  {
    id: 'volume-advection',
    name: 'Volume Advection',
    inspiredBy: 'Nebulae, aurora, smoke',
    tagline: 'A true 3D density volume advects through a curl field, then raymarches into nebular light.'
  },
  {
    id: 'belousov-zhabotinsky',
    name: 'Belousov–Zhabotinsky',
    inspiredBy: 'Oscillating chemical waves',
    tagline: 'An excitable chemical medium throws spiral autowaves, refractory scars, and clock-reaction color pulses across the canvas.'
  },
  {
    id: 'ferrofluid-rosensweig',
    name: 'Ferrofluid Rosensweig',
    inspiredBy: 'Magnetic liquid spike lattices',
    tagline: 'A black mirror breaks into magnetically ordered spikes, hex ridges, pearl highlights, and liquid-metal self-shadow.'
  },
  {
    id: 'lichtenberg-tree',
    name: 'Lichtenberg Tree',
    inspiredBy: 'Dielectric breakdown and frozen lightning',
    tagline: 'A biased electric field grows luminous discharge trees through an insulating medium, then leaves ghost charge in the glass.'
  },
  {
    id: 'saffman-taylor',
    name: 'Saffman–Taylor Fingers',
    inspiredBy: 'Viscous fingering in Hele-Shaw cells',
    tagline: 'A low-viscosity invader splits, shields, and blooms through a denser fluid like ink becoming coral.'
  },
  {
    id: 'faraday-waves',
    name: 'Faraday Waves',
    inspiredBy: 'Parametric standing waves on vibrating fluids',
    tagline: 'A vertically driven liquid surface snaps into squares, hexagons, quasipatterns, and strobing half-frequency ridges.'
  },
  {
    id: 'rayleigh-benard',
    name: 'Rayleigh–Bénard Cells',
    inspiredBy: 'Heated-fluid convection cells',
    tagline: 'Heat rises into hexagonal convection cathedrals: hot plumes, cool sinking seams, and rolling nonlinear order.'
  },
  {
    id: 'karman-vortex-street',
    name: 'Kármán Vortex Street',
    inspiredBy: 'Alternating vortices behind bluff bodies',
    tagline: 'A wake sheds alternating vortices behind an obstacle, turning engineering instability into a river of smoke glyphs.'
  },
  {
    id: 'magnetic-domains',
    name: 'Magnetic Domains',
    inspiredBy: 'Labyrinth and bubble domains in thin films',
    tagline: 'A phase-field magnet flips between stripes, mazes, and bubbles as wall energy and field pressure wrestle in real time.'
  },
  {
    id: 'liesegang-rings',
    name: 'Liesegang Rings',
    inspiredBy: 'Periodic mineral precipitation bands',
    tagline: 'Supersaturation freezes into logarithmic mineral bands: agate ghosts, iron halos, and geological time made visible.'
  },
  {
    id: 'sandpile-avalanches',
    name: 'Sandpile Avalanches',
    inspiredBy: 'Self-organized criticality',
    tagline: 'Grains accumulate at the edge of order, then avalanche through fractal lightning scars of criticality.'
  }
];

export const WEBGPU_KERNEL_BASE_URL = '/nature-kernels/index.html';
