import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.offset.pay',
  appName: 'OffSet',
  webDir: 'dist',
  server: {
    // Keep Android's WebView and the local Spring Boot URL on HTTP during development.
    androidScheme: 'http',
    cleartext: true
  }
};

export default config;
