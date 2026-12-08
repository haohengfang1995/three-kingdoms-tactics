import { defineConfig } from 'vite';
import { duelServer } from './server/duel-server';

export default defineConfig({
  plugins: [duelServer()],
});
