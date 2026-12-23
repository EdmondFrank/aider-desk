import type { ReactIconsMap } from './extension-icons';

// Fallback for builds that do not emit the prebuilt icon pack asset (dev server, Electron build).
// Importing the packs as namespaces here keeps the whole pack in the bundle it ends up in, which is
// why the lite renderer swaps this module for a stub (see scripts/icon-packs-plugin.ts).
export const loadInlineReactIcons = (): Promise<ReactIconsMap> => {
  return Promise.all([
    import('react-icons/fi'),
    import('react-icons/fa'),
    import('react-icons/md'),
    import('react-icons/ai'),
    import('react-icons/bi'),
    import('react-icons/bs'),
    import('react-icons/cg'),
    import('react-icons/di'),
    import('react-icons/fc'),
    import('react-icons/gi'),
    import('react-icons/go'),
    import('react-icons/gr'),
    import('react-icons/hi'),
    import('react-icons/im'),
    import('react-icons/io'),
    import('react-icons/io5'),
    import('react-icons/ri'),
    import('react-icons/si'),
    import('react-icons/tb'),
    import('react-icons/ti'),
    import('react-icons/vsc'),
    import('react-icons/wi'),
  ]).then(([Fi, Fa, Md, Ai, Bi, Bs, Cg, Di, Fc, Gi, Go, Gr, Hi, Im, Io, Io5, Ri, Si, Tb, Ti, Vsc, Wi]) => ({
    Fi,
    Fa,
    Md,
    Ai,
    Bi,
    Bs,
    Cg,
    Di,
    Fc,
    Gi,
    Go,
    Gr,
    Hi,
    Im,
    Io,
    Io5,
    Ri,
    Si,
    Tb,
    Ti,
    Vsc,
    Wi,
  }));
};
