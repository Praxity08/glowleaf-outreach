import { Conversations } from "./Conversations";

export const metadata = { title: "Glowleaf · Conversations" };

export default async function Page({ searchParams }: { searchParams: Promise<{ creator?: string | string[] }> }) {
  const { creator } = await searchParams;
  return <Conversations initial={typeof creator === "string" ? creator : null} />;
}
