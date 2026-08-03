import FuturesMarketEditClient from "./futures-edit-client";

export default async function FuturesMarketEditPage({
  params,
}: {
  params: Promise<{ symbol: string }>;
}) {
  const { symbol } = await params;
  return (
    <FuturesMarketEditClient symbol={decodeURIComponent(symbol)} />
  );
}
