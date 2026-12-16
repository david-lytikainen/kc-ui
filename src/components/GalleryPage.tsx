import GalleryPreview from "./GalleryPreview";


type GalleryPageProps = {
  onOpenItem: (itemId: number) => void;
  onOpenOrder: (orderNumber: string) => void;
  onBackToHome: () => void;
};

export default function GalleryPage({ onOpenItem, onOpenOrder, onBackToHome }: GalleryPageProps) {
  return <GalleryPreview mode="full" onOpenItem={onOpenItem} onOpenOrder={onOpenOrder} onBackToHome={onBackToHome} />;
}
