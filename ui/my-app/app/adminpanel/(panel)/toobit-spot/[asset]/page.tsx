import SpotAssetEditClient from "./asset-edit-client";

export default async function SpotAssetEditPage({
  params,
}: {
  params: Promise<{ asset: string }>;
}) {
  const { asset } = await params;
  return <SpotAssetEditClient baseAsset={decodeURIComponent(asset)} />;
}
