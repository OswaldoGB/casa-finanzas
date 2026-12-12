import { getRides } from "@/features/rides/queries";
import { RidesView } from "@/features/rides/components/rides-view";

export const metadata = { title: "Raites" };

export default async function RidesPage() {
  return <RidesView data={await getRides()} />;
}
