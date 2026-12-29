import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { AdminReview, Category, categoryApi, GalleryDraft, galleryApi, GalleryItem, GallerySummary, orderApi, OrderSummary, reviewApi, User } from "../api";
import LoadingStatus from "./LoadingStatus";
import RefreshableImage from "./RefreshableImage";

type ProfilePageProps = {
  token: string;
  user: User;
  onGalleryChanged: () => void;
  onOpenOrder: (orderNumber: string) => void;
  onLogout: () => void;
};

const emptyDraft: GalleryDraft = { title: "", description: "", price: "" };
const ordersPageSize = 6;
type SelectedGalleryImage = {
  file: File;
  previewUrl: string;
};

function getOrderKindLabel(orderKind: string) {
  return { gallery: "Gallery order", gallery_inquiry: "Gallery inquiry" }[orderKind] ?? "Commission";
}

function formatRelativeAge(value: string, now: number) {
  const hasTimezone = /(?:z|[+-]\d{2}:?\d{2})$/i.test(value);
  const createdAt = new Date(hasTimezone ? value : `${value}Z`);
  const createdAtTime = createdAt.getTime();
  if (Number.isNaN(createdAtTime)) {
    return "";
  }

  const diffMs = now - createdAtTime;
  if (diffMs < 60 * 1000) {
    return "just now";
  }

  const minuteMs = 60 * 1000;
  const hourMs = 60 * minuteMs;
  const dayMs = 24 * hourMs;

  if (diffMs < hourMs) {
    return `${Math.floor(diffMs / minuteMs)}m ago`;
  }
  if (diffMs < dayMs) {
    return `${Math.floor(diffMs / hourMs)}h ago`;
  }
  if (diffMs < 7 * dayMs) {
    return `${Math.floor(diffMs / dayMs)}d ago`;
  }
  return createdAt.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatReviewDate(value: string | null) {
  if (!value) {
    return "Not redeemed";
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleString();
}

function getReviewOrderKindLabel(orderKind: string) {
  return { gallery: "Gallery order", gallery_inquiry: "Gallery inquiry" }[orderKind] ?? "Commission";
}

function revokeObjectUrls(images: SelectedGalleryImage[]) {
  images.forEach((image) => {
    if (image.previewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(image.previewUrl);
    }
  });
}

export default function ProfilePage({ token, user, onGalleryChanged, onOpenOrder, onLogout }: ProfilePageProps) {
  const [items, setItems] = useState<GallerySummary[]>([]);
  const [galleryError, setGalleryError] = useState("");
  const [galleryMessage, setGalleryMessage] = useState("");
  const [galleryListError, setGalleryListError] = useState("");
  const [galleryListMessage, setGalleryListMessage] = useState("");
  const [isLoadingItems, setIsLoadingItems] = useState(user.role === "admin");
  const [draft, setDraft] = useState<GalleryDraft>(emptyDraft);
  const [editingItem, setEditingItem] = useState<GalleryItem | null>(null);
  const [loadingItemId, setLoadingItemId] = useState<number | null>(null);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [isDesktopGallery, setIsDesktopGallery] = useState(false);
  const [editingImageIds, setEditingImageIds] = useState<number[]>([]);
  const [selectedImages, setSelectedImages] = useState<SelectedGalleryImage[]>([]);
  const [isSavingGallery, setIsSavingGallery] = useState(false);
  const [updatingGalleryItemId, setUpdatingGalleryItemId] = useState<number | null>(null);
  const [isSavingGalleryOrder, setIsSavingGalleryOrder] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryName, setCategoryName] = useState("");
  const [editingCategoryId, setEditingCategoryId] = useState<number | null>(null);
  const [categoryError, setCategoryError] = useState("");
  const [categoryMessage, setCategoryMessage] = useState("");
  const [isSavingCategory, setIsSavingCategory] = useState(false);
  const [updatingCategoryId, setUpdatingCategoryId] = useState<number | null>(null);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [isLoadingOrders, setIsLoadingOrders] = useState(user.role === "admin");
  const [ordersError, setOrdersError] = useState("");
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [reviewsPage, setReviewsPage] = useState(1);
  const [reviewsTotal, setReviewsTotal] = useState(0);
  const [isLoadingReviews, setIsLoadingReviews] = useState(user.role === "admin");
  const [reviewsError, setReviewsError] = useState("");
  const isUpdatingGallery = isSavingGallery || loadingItemId !== null || updatingGalleryItemId !== null || isSavingGalleryOrder;
  const isUpdatingCategory = isSavingCategory || updatingCategoryId !== null;

  useEffect(() => {
    if (!galleryError && !galleryMessage && !galleryListError && !galleryListMessage && !categoryError && !categoryMessage && !ordersError && !reviewsError) {
      return;
    }
    const timeoutId = window.setTimeout(() => {
      setGalleryError("");
      setGalleryMessage("");
      setGalleryListError("");
      setGalleryListMessage("");
      setCategoryError("");
      setCategoryMessage("");
      setOrdersError("");
      setReviewsError("");
    }, 3000);
    return () => window.clearTimeout(timeoutId);
  }, [galleryError, galleryMessage, galleryListError, galleryListMessage, categoryError, categoryMessage, ordersError, reviewsError]);
  useEffect(() => {
    return () => {
      revokeObjectUrls(selectedImages);
    };
  }, [selectedImages]);

  useEffect(() => {
    const desktopQuery = window.matchMedia("(min-width: 992px)");
    const updateDesktopGallery = () => setIsDesktopGallery(desktopQuery.matches);
    updateDesktopGallery();
    desktopQuery.addEventListener("change", updateDesktopGallery);
    return () => desktopQuery.removeEventListener("change", updateDesktopGallery);
  }, []);

  useEffect(() => {
    if (user.role !== "admin") {
      return;
    }

    async function loadAdminState() {
      try {
        setIsLoadingItems(true);
        setGalleryError("");
        setCategoryError("");
        const [nextItems, nextCategories] = await Promise.all([galleryApi.listAdmin(token), categoryApi.listAdmin(token)]);
        setItems(nextItems);
        setCategories(nextCategories.sort((left, right) => Number(left.isArchived) - Number(right.isArchived)));
      } catch (nextError) {
        const message = nextError instanceof Error ? nextError.message : "Unable to load admin tools.";
        setGalleryError(message);
        setCategoryError(message);
      } finally {
        setIsLoadingItems(false);
      }
    }

    void loadAdminState();
  }, [token, user.role]);

  useEffect(() => {
    if (user.role !== "admin") {
      return;
    }

    async function loadOrders() {
      try {
        setIsLoadingOrders(true);
        setOrdersError("");
        const response = await orderApi.listAdmin(token, ordersPage, ordersPageSize);
        setOrders(response.items);
        setOrdersTotal(response.total);
      } catch (nextError) {
        setOrdersError(nextError instanceof Error ? nextError.message : "Unable to load orders.");
      } finally {
        setIsLoadingOrders(false);
      }
    }

    void loadOrders();
  }, [ordersPage, token, user.role]);

  useEffect(() => {
    if (user.role !== "admin") {
      return;
    }

    async function loadReviews() {
      try {
        setIsLoadingReviews(true);
        setReviewsError("");
        const response = await reviewApi.listAdmin(token, reviewsPage);
        setReviews(response.items);
        setReviewsTotal(response.total);
      } catch (nextError) {
        setReviewsError(nextError instanceof Error ? nextError.message : "Unable to load reviews.");
      } finally {
        setIsLoadingReviews(false);
      }
    }

    void loadReviews();
  }, [reviewsPage, token, user.role]);

  const isEditing = editingItem !== null;
  const orderedCategories = [...categories].sort((left, right) => Number(left.isArchived) - Number(right.isArchived));
  const orderedEditingImages = editingItem
    ? editingImageIds.map((imageId) => editingItem.images.find((image) => image.id === imageId)).filter((image): image is NonNullable<typeof image> => Boolean(image))
    : [];

  const resetDraft = () => {
    revokeObjectUrls(selectedImages);
    setDraft(emptyDraft);
    setEditingItem(null);
    setEditingImageIds([]);
    setSelectedImages([]);
  };

  const reloadCategories = async () => {
    setCategories(await categoryApi.listAdmin(token));
  };

  const handleUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const nextFiles = Array.from(event.target.files ?? []);
    if (!nextFiles.length) {
      return;
    }
    if (nextFiles.length > 5) {
      setGalleryError("Choose up to 5 images per gallery item.");
      event.target.value = "";
      return;
    }
    revokeObjectUrls(selectedImages);
    const nextSelectedImages = nextFiles.map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setGalleryError("");
    setGalleryMessage(`${nextFiles.length} image${nextFiles.length === 1 ? "" : "s"} ready to save.`);
    setSelectedImages(nextSelectedImages);
    event.target.value = "";
  };

  const editGalleryItem = async (id: number) => {
    if (isUpdatingGallery) return;
    setLoadingItemId(id);
    setGalleryListError("");
    try {
      const item = await galleryApi.getItem(id, token);
      resetDraft();
      setEditingItem(item);
      setEditingImageIds(item.images.map(image => image.id));
      setDraft({ title: item.title, description: item.description, price: item.priceCents !== null ? (item.priceCents / 100).toFixed(2) : "" });
    } catch (nextError) {
      setGalleryListError(nextError instanceof Error ? nextError.message : "Unable to load gallery item.");
    } finally {
      setLoadingItemId(null);
    }
  };

  const updateItems = (nextItems: GallerySummary[]) => {
    setItems(nextItems.sort((left, right) => Number(right.isPublished) - Number(left.isPublished) || left.displayOrder - right.displayOrder || left.id - right.id));
    onGalleryChanged();
  };

  const handleGallerySubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isUpdatingGallery) return;
    try {
      setIsSavingGallery(true);
      setGalleryError("");
      setGalleryMessage("");
      if (!selectedImages.length && !isEditing) {
        throw new Error("Choose at least one image before saving this gallery item.");
      }
      const selectedFiles = selectedImages.map((image) => image.file);
      const saved = editingItem
        ? await galleryApi.update(token, editingItem.id, draft, selectedFiles, editingImageIds)
        : await galleryApi.create(token, draft, selectedFiles);
      updateItems([...items.filter(item => item.id !== saved.id), saved]);
      resetDraft();
      setGalleryMessage(isEditing ? "Gallery item updated." : "Gallery item created.");
    } catch (nextError) {
      setGalleryError(nextError instanceof Error ? nextError.message : "Unable to save gallery item.");
    } finally {
      setIsSavingGallery(false);
    }
  };

  const toggleArchiveGallery = async (item: GallerySummary) => {
    if (isUpdatingGallery) return;
    setUpdatingGalleryItemId(item.id);
    try {
      setGalleryListError("");
      setGalleryListMessage("");
      const change = await galleryApi.setPublished(token, item.id, !item.isPublished);
      updateItems(items.map(current => current.id === item.id ? { ...current, ...change } : current));
      if (editingItem?.id === item.id) {
        resetDraft();
      }
      setGalleryListMessage(item.isPublished ? "Gallery item archived." : "Gallery item restored.");
    } catch (nextError) {
      setGalleryListError(nextError instanceof Error ? nextError.message : "Unable to update gallery item.");
    } finally {
      setUpdatingGalleryItemId(null);
    }
  };

  const saveOrder = async (orderedItems: GallerySummary[]) => {
    setIsSavingGalleryOrder(true);
    try {
      setGalleryListError("");
      setGalleryListMessage("");
      await galleryApi.reorder(token, orderedItems.map((item) => item.id));
      updateItems(orderedItems.map((item, index) => ({ ...item, displayOrder: (index + 1) * 10 })));
      setGalleryListMessage("Gallery order saved.");
    } catch (nextError) {
      setItems(items);
      setGalleryListError(nextError instanceof Error ? nextError.message : "Unable to save order.");
    } finally {
      setIsSavingGalleryOrder(false);
    }
  };

  const moveGalleryItem = async (itemId: number, direction: -1 | 1) => {
    if (isUpdatingGallery) {
      return;
    }

    const fromIndex = items.findIndex((item) => item.id === itemId);
    const toIndex = fromIndex + direction;
    if (fromIndex === -1 || toIndex < 0 || toIndex >= items.length || items[fromIndex].isPublished !== items[toIndex].isPublished) {
      return;
    }

    const nextItems = [...items];
    [nextItems[fromIndex], nextItems[toIndex]] = [nextItems[toIndex], nextItems[fromIndex]];
    setItems(nextItems);
    await saveOrder(nextItems);
  };

  const handleDrop = async (targetId: number) => {
    if (isUpdatingGallery || draggingId === null || draggingId === targetId) {
      return;
    }

    const nextItems = [...items];
    const fromIndex = nextItems.findIndex((item) => item.id === draggingId);
    const toIndex = nextItems.findIndex((item) => item.id === targetId);
    if (fromIndex === -1 || toIndex === -1 || nextItems[fromIndex].isPublished !== nextItems[toIndex].isPublished) {
      return;
    }

    const [movedItem] = nextItems.splice(fromIndex, 1);
    nextItems.splice(toIndex, 0, movedItem);
    setItems(nextItems);
    setDraggingId(null);
    await saveOrder(nextItems);
  };

  const handleCategorySubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isUpdatingCategory) return;
    setIsSavingCategory(true);
    try {
      setCategoryError("");
      setCategoryMessage("");
      if (editingCategoryId !== null) {
        const category = categories.find((item) => item.id === editingCategoryId);
        if (!category) {
          throw new Error("Service not found.");
        }
        await categoryApi.update(token, editingCategoryId, categoryName, category.isArchived);
      } else {
        await categoryApi.create(token, categoryName);
      }
      await reloadCategories().finally(() => {
        setCategoryName("");
        setEditingCategoryId(null);
      });
      setCategoryMessage(editingCategoryId !== null ? "Service updated." : "Service created.");
    } catch (nextError) {
      setCategoryError(nextError instanceof Error ? nextError.message : "Unable to save service.");
    } finally {
      setIsSavingCategory(false);
    }
  };

  const toggleArchiveCategory = async (category: Category) => {
    if (isUpdatingCategory) return;
    setUpdatingCategoryId(category.id);
    try {
      setCategoryError("");
      setCategoryMessage("");
      await categoryApi.update(token, category.id, category.name, !category.isArchived);
      await reloadCategories();
      setCategoryMessage(category.isArchived ? "Service restored." : "Service archived.");
    } catch (nextError) {
      setCategoryError(nextError instanceof Error ? nextError.message : "Unable to update service.");
    } finally {
      setUpdatingCategoryId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(ordersTotal / ordersPageSize));
  const reviewsTotalPages = Math.max(1, Math.ceil(reviewsTotal / 10));
  const moveEditingImage = (imageId: number, direction: -1 | 1) => {
    setEditingImageIds((current) => {
      const currentIndex = current.findIndex((id) => id === imageId);
      const nextIndex = currentIndex + direction;
      if (currentIndex === -1 || nextIndex < 0 || nextIndex >= current.length) {
        return current;
      }
      const nextIds = [...current];
      const [movedId] = nextIds.splice(currentIndex, 1);
      nextIds.splice(nextIndex, 0, movedId);
      return nextIds;
    });
    setGalleryMessage("");
    setGalleryError("");
  };

  const hasGalleryImage = selectedImages.length > 0 || orderedEditingImages.length > 0;
  const canSaveGallery = Boolean(draft.title.trim() && draft.description.trim() && hasGalleryImage) && !isUpdatingGallery;
  const canSaveCategory = Boolean(categoryName.trim()) && !isUpdatingCategory;

  return (
    <section className="d-grid gap-3">

      {user.role === "admin" ? (
        <>
          <section>
            <div>
              <h3 className="mt-3 mb-4">Admin Tools</h3>
            </div>

            <details id="all-orders" className="card overflow-hidden" open={window.location.hash === "#all-orders"}>
              <summary className="p-3 fw-bold">
                All Orders
                {ordersError ? <span className="ms-2 text-danger small fw-normal">{ordersError}</span> : null}
              </summary>
              <div className="p-3 border-top d-grid gap-3">
                {isLoadingOrders ? <p className="text-muted"><LoadingStatus>Loading orders...</LoadingStatus></p> : null}
                {!isLoadingOrders ? (
                  <div className="row row-cols-1 row-cols-lg-2 g-3">
                    {orders.map((order) => (
                      <article key={order.orderNumber} className="col"><div className="card h-100 p-3 d-grid gap-2">
                        <div className="d-flex flex-wrap gap-2 align-items-center justify-content-between">
                          <p className="mb-0 fw-bold">{order.orderNumber}</p>
                          <div className="d-flex align-items-center gap-2 ms-auto">
                            <p className="mb-0 text-muted small text-nowrap">{formatRelativeAge(order.createdAt, Date.now())}</p>
                            <span className="badge rounded-pill bg-light text-dark border">
                              {getOrderKindLabel(order.orderKind)}
                            </span>
                          </div>
                        </div>
                        <p className="mb-0 text-muted">{order.customerName} · {order.categoryName}</p>
                        <p className="mb-0 text-muted small">{order.customerEmail}</p>
                        <div className="d-flex align-items-center gap-2">
                          <p className="mb-0 text-muted">Status: {order.status}</p>
                        </div>
                        {order.amountCents !== null ? <p className="mb-0 text-muted">Amount: {(order.amountCents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" })}</p> : null}
                        {order.canOpen ? <button className="btn btn-outline-primary btn-sm" type="button" onClick={() => onOpenOrder(order.orderNumber)}>Open order</button> : null}
                      </div></article>
                    ))}
                  </div>
                ) : null}
                <div className="d-flex flex-wrap gap-2 align-items-center justify-content-center">
                  <button className="btn btn-outline-secondary btn-sm" type="button" disabled={isLoadingOrders || ordersPage === 1} onClick={() => setOrdersPage((current) => current - 1)}><i className="fa-solid fa-chevron-left"></i></button>
                  <p className="text-muted mb-0">Page {ordersPage} of {totalPages}</p>
                  <button className="btn btn-outline-secondary btn-sm" type="button" disabled={isLoadingOrders || ordersPage >= totalPages} onClick={() => setOrdersPage((current) => current + 1)}><i className="fa-solid fa-chevron-right"></i></button>
                </div>
              </div>
            </details>



            <details open={isEditing} className="card overflow-hidden mt-3">
              <summary className="p-3 fw-bold">
                {isEditing ? "Edit Gallery Item" : "Create Gallery Item"}
                {galleryError ? <span className="ms-2 text-danger small fw-normal">{galleryError}</span> : null}
                {galleryMessage ? <span className="ms-2 text-success small fw-normal">{galleryMessage}</span> : null}
              </summary>
              <div className="p-3 border-top">
                <form onSubmit={handleGallerySubmit} className="d-grid gap-3">
                  <input className="form-control" required value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} placeholder="Title" />
                  <textarea className="form-control" style={{ resize: "none" }} required value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} placeholder="Description" rows={2} />
                  <input className="form-control" type="number" min="0" step="0.01" value={draft.price} onChange={(event) => { const value = event.target.value; if (/^\d*(\.\d{0,2})?$/.test(value)) { setDraft((current) => ({ ...current, price: value })); } }} placeholder="Optional price in dollars" inputMode="decimal" />
                  <label className="form-label text-muted mb-0">
                    <span className="d-block mb-2">{isEditing ? "Replace artwork images" : "Artwork images"} (up to 5)</span>
                    <input className="form-control" type="file" accept="image/*" multiple onChange={handleUpload} />
                  </label>
                  {selectedImages.length ? (
                    <div className="card p-3 d-grid gap-3">
                      <div>
                        <p className="fw-bold mb-1">Selected images</p>
                        <p className="text-muted small mb-0">Gallery cards use a 4:3 cover frame. The detail page shows the full image.</p>
                      </div>
                      <div className="row row-cols-2 row-cols-sm-4 row-cols-md-6 g-2">
                        {selectedImages.map((image, index) => (
                          <div key={image.previewUrl} className="col"><div className="border rounded overflow-hidden"><img className="gallery-cover" src={image.previewUrl} alt={`Selected preview ${index + 1}`} /></div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : editingItem && orderedEditingImages.length ? (
                    <div className="d-grid gap-2">
                      <p className="text-muted small mb-0">The first image is the cover image across the gallery and order pages.</p>
                      <div className="row row-cols-2 row-cols-sm-4 row-cols-md-6 g-2">
                        {orderedEditingImages.map((image, index) => (
                          <div key={image.id} className="col"><div className="card p-2 d-grid gap-2">
                            <RefreshableImage className="gallery-cover" src={image.imageUrl} renew={async () => (await galleryApi.getItem(editingItem.id, token)).images.find(next => next.id === image.id)?.imageUrl} alt={`Selected preview ${index + 1}`} />
                            <p className="small fw-bold mb-0">Image {index + 1}{index === 0 ? " (Cover)" : ""}</p>
                            <div className="d-flex gap-2">
                              <button className="btn btn-outline-secondary btn-sm flex-fill" type="button" onClick={() => moveEditingImage(image.id, -1)} disabled={index === 0 || isSavingGallery}>Up</button>
                              <button className="btn btn-outline-secondary btn-sm flex-fill" type="button" onClick={() => moveEditingImage(image.id, 1)} disabled={index === orderedEditingImages.length - 1 || isSavingGallery}>Down</button>
                            </div>
                          </div></div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <div className="d-flex justify-content-center">
                    <button className={`btn btn-primary ${isEditing ? "w-50" : "w-100"}`} type="submit" aria-label={isEditing ? "Save gallery item" : undefined} disabled={!canSaveGallery || isSavingGallery} aria-busy={isSavingGallery || undefined}>
                      <span className="position-relative">
                        <span className={isSavingGallery ? "opacity-0" : undefined}>{isEditing ? <i className="fa-solid fa-check"></i> : "Create item"}</span>
                        {isSavingGallery && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
                      </span>
                    </button>
                    {isEditing ? <button className="btn btn-danger w-50" type="button" disabled={isSavingGallery} onClick={resetDraft}><i className="fa-solid fa-xmark"></i></button> : null}
                  </div>
                </form>
              </div>
            </details>



            <details className="card overflow-hidden mt-3">
              <summary className="p-3 fw-bold">
                Existing Gallery
                {isSavingGalleryOrder ? <span className="ms-2 text-muted small fw-normal"><LoadingStatus>Saving order...</LoadingStatus></span> : null}
                {galleryListError ? <span className="ms-2 text-danger small fw-normal">{galleryListError}</span> : null}
                {galleryListMessage ? <span className="ms-2 text-success small fw-normal">{galleryListMessage}</span> : null}
              </summary>
              <div className="p-3 border-top d-grid gap-3">
                {isLoadingItems ? <p className="text-muted"><LoadingStatus>Loading admin gallery...</LoadingStatus></p> : null}
                {!isLoadingItems ? (
                  <div className="d-grid gap-3">
                    <div className="row row-cols-1 row-cols-md-3 row-cols-xl-5 g-3">
                      {items.map((item, index) => (
                        <article key={item.id} className="col"><div className="card position-relative h-100 p-3 d-grid gap-3" draggable={isDesktopGallery && !isUpdatingGallery} style={isDesktopGallery ? { cursor: "grab" } : undefined} onDragStart={() => setDraggingId(item.id)} onDragEnd={() => setDraggingId(null)} onDragOver={(event) => event.preventDefault()} onDrop={() => void handleDrop(item.id)}>
                          <span className="position-absolute top-0 end-0 p-2 text-success fw-bold d-none d-lg-inline"><i className="fa-solid fa-grip"></i></span>
                          <div className="d-flex justify-content-between align-items-start gap-2">
                            <div className="d-grid gap-2"><p className="mb-0 fw-bold">{item.title}</p>{item.isSold ? <p className="mb-0 text-danger small fw-bold text-uppercase">Sold</p> : null}</div>
                            <button className="btn btn-outline-secondary btn-sm d-lg-none" type="button" onClick={() => void moveGalleryItem(item.id, -1)} disabled={isUpdatingGallery || index === 0 || items[index - 1].isPublished !== item.isPublished}><i className="fa-solid fa-arrow-up me-1"></i>Up</button>
                          </div>
                          <div className="d-flex flex-wrap gap-2 align-items-center">
                            <button className="btn btn-outline-primary btn-sm" type="button" aria-label="Edit gallery item" onClick={() => void editGalleryItem(item.id)} disabled={isUpdatingGallery || loadingItemId === item.id} aria-busy={loadingItemId === item.id || undefined}>
                              <span className="position-relative">
                                <span className={loadingItemId === item.id ? "opacity-0" : undefined}><i className="fa-solid fa-pencil"></i></span>
                                {loadingItemId === item.id && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
                              </span>
                            </button>
                            <button className="btn btn-outline-danger btn-sm" type="button" onClick={() => void toggleArchiveGallery(item)} disabled={isUpdatingGallery || updatingGalleryItemId === item.id} aria-busy={updatingGalleryItemId === item.id || undefined}>
                              <span className="position-relative">
                                <span className={updatingGalleryItemId === item.id ? "opacity-0" : undefined}>{item.isPublished ? "Archive" : "Restore"}</span>
                                {updatingGalleryItemId === item.id && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
                              </span>
                            </button>
                            <button className="btn btn-outline-secondary btn-sm ms-auto d-lg-none" type="button" onClick={() => void moveGalleryItem(item.id, 1)} disabled={isUpdatingGallery || index === items.length - 1 || items[index + 1].isPublished !== item.isPublished}><i className="fa-solid fa-arrow-down me-1"></i>Down</button>
                          </div>
                        </div></article>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </details>

            <details className="card overflow-hidden mt-3">
              <summary className="p-3 fw-bold">
                Existing Services
                {categoryError ? <span className="ms-2 text-danger small fw-normal">{categoryError}</span> : null}
                {categoryMessage ? <span className="ms-2 text-success small fw-normal">{categoryMessage}</span> : null}
              </summary>
              <div className="p-3 border-top d-grid gap-3">
                <form onSubmit={handleCategorySubmit} className="d-grid gap-3">
                  <div className="input-group">
                    <input className="form-control" required value={categoryName} onChange={(event) => setCategoryName(event.target.value)} placeholder="Enter new service name" />
                    <button className="btn btn-primary" type="submit" aria-label={editingCategoryId !== null ? "Save service" : undefined} disabled={!canSaveCategory || isSavingCategory} aria-busy={isSavingCategory || undefined}>
                      <span className="position-relative">
                        <span className={isSavingCategory ? "opacity-0" : undefined}>{editingCategoryId !== null ? <i className="fa-solid fa-check"></i> : "Create"}</span>
                        {isSavingCategory && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
                      </span>
                    </button>
                    {editingCategoryId !== null ? <button className="btn btn-danger" type="button" disabled={isSavingCategory} onClick={() => { setEditingCategoryId(null); setCategoryName(""); }}><i className="fa-solid fa-xmark"></i></button> : null}
                  </div>
                </form>
                <div className="row row-cols-1 row-cols-md-3 row-cols-xl-5 g-3">
                  {orderedCategories.map((category) => (
                    <div key={category.id} className="col"><div className="card p-3 d-grid gap-2">
                      <p className="fw-bold mb-0">{category.name}</p>
                      <div className="d-flex flex-wrap gap-2">
                        <button className="btn btn-outline-primary btn-sm" type="button" disabled={isUpdatingCategory} onClick={() => { setEditingCategoryId(category.id); setCategoryName(category.name); }}><i className="fa-solid fa-pencil"></i></button>
                        <button className="btn btn-outline-danger btn-sm" type="button" onClick={() => void toggleArchiveCategory(category)} disabled={isUpdatingCategory || updatingCategoryId === category.id} aria-busy={updatingCategoryId === category.id || undefined}>
                          <span className="position-relative">
                            <span className={updatingCategoryId === category.id ? "opacity-0" : undefined}>{category.isArchived ? "Restore" : "Archive"}</span>
                            {updatingCategoryId === category.id && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
                          </span>
                        </button>
                      </div>
                    </div></div>
                  ))}
                </div>
              </div>
            </details>

            <details className="card overflow-hidden mt-3">
              <summary className="p-3 fw-bold">
                <div className="d-inline-flex align-items-center">
                  <span>Customer Reviews</span>
                  <span className="badge rounded-pill bg-light text-dark border ms-2">{reviewsTotal}</span>
                  {reviewsError ? <span className="ms-2 text-danger small fw-normal">{reviewsError}</span> : null}
                </div>
              </summary>
              <div className="p-3 border-top d-grid gap-3">
                {isLoadingReviews ? <p className="text-muted mb-0"><LoadingStatus>Loading reviews...</LoadingStatus></p> : null}
                {!isLoadingReviews && !reviews.length ? <p className="text-muted mb-0">No reviews yet.</p> : null}
                {!isLoadingReviews ? reviews.map((review) => (
                  <article key={review.id} className="card p-3 gap-2">
                    <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                      <div className="d-flex flex-wrap align-items-center gap-2">
                        <span className="badge rounded-pill bg-light text-dark border">Review #{review.id}</span>

                        <span className="text-warning" aria-label={`${review.rating} out of 5 stars`}>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</span>
                      </div>
                      <span className="text-muted small">{formatReviewDate(review.createdAt)}</span>
                    </div>
                    <p className="mb-0 small"><strong>Customer:</strong> {review.customerEmail}</p>
                    <p className="mb-0" style={{ whiteSpace: "pre-wrap" }}>{review.body}</p>
                    <div className="row row-cols-1 row-cols-md-2 g-2 small">
                      <p className="col mb-0"><strong>Reward awarded:</strong> {review.discountAwarded ? "Yes" : "No"}</p>
                      <p className="col mb-0"><strong>Reward code:</strong> {review.discountCode || "None"}</p>
                      <p className="col mb-0"><strong>Redeemed order:</strong> {review.discountRedeemedOrderNumber || "Not redeemed"}</p>
                    </div>
                    <button className="btn btn-outline-primary btn-sm" type="button" onClick={() => onOpenOrder(review.orderNumber)}>Open order</button>
                  </article>
                )) : null}
                {!isLoadingReviews && reviewsTotalPages > 1 ? <div className="d-flex flex-wrap align-items-center gap-2">
                  <button className="btn btn-outline-secondary btn-sm" type="button" disabled={reviewsPage === 1} onClick={() => setReviewsPage((current) => current - 1)}><i className="fa-solid fa-chevron-left"></i></button>
                  <p className="text-muted mb-0">Page {reviewsPage} of {reviewsTotalPages}</p>
                  <button className="btn btn-outline-secondary btn-sm" type="button" disabled={reviewsPage >= reviewsTotalPages} onClick={() => setReviewsPage((current) => current + 1)}><i className="fa-solid fa-chevron-right"></i></button>
                </div> : null}
              </div>
            </details>
          </section>
        </>
      ) : null}

    </section>
  );
}
