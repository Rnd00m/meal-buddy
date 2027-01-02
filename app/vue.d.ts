// Plain TypeScript needs a fallback for Vue single-file components.
declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent;
  export default component;
}
