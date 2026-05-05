import { defineConfig } from '@painda/wizard';

export default defineConfig({
  app: {
    id: 'com.example.hello',
    name: 'Hello App',
    version: '0.1.0',
    publisher: 'Painda Tools',
    publisherUrl: 'https://example.com',
    tagline: 'A demo for painda-wizard',
  },
  branding: {
    primaryColor: '#4f46e5',
    accentColor: '#a855f7',
    logo: './assets/logo.png',
    theme: 'dark',
  },
  pages: {
    welcome: {
      title: 'Willkommen bei Hello App',
      subtitle: 'Diese Anwendung wird auf deinem Computer installiert.',
    },
    license: {
      file: './assets/license.txt',
      mustScroll: true,
    },
    privacy: {
      file: './assets/privacy.txt',
    },
    options: {
      allowChangeInstallPath: true,
      desktopShortcut: true,
      startMenuShortcut: true,
    },
    finish: {
      runApp: true,
      links: [
        { label: 'Documentation', url: 'https://example.com/docs' },
        { label: 'Support', url: 'https://example.com/support' },
      ],
    },
  },
  payload: {
    from: './fake-payload',
    executable: 'Hello.exe',
  },
  output: {
    dir: 'dist-installer',
    filename: '${name}-Setup-${version}.exe',
  },
});
