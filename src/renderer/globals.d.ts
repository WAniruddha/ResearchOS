import type { DesktopAPI } from '../contracts/desktop';
declare global {
  interface Window { researchOS?: DesktopAPI }
}
