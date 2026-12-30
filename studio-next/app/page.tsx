import { availability } from "../lib/studio/dispatch";
import StudioApp from "./studio/studio-app";

export const dynamic = "force-dynamic";

export default function Page() {
  return <StudioApp available={availability(process.env)} />;
}
