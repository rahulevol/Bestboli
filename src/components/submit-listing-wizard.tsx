"use client";

import { useEffect, useRef, useState } from "react";
import {
  parseRazorpayCheckoutDetails,
  RazorpayBidCheckout,
  type RazorpayCheckoutDetails,
} from "@/components/razorpay-bid-checkout";
import { formatMoney, unitsToMinor } from "@/lib/money";
import type { Category, ListingType, Subcategory } from "@/types/domain";

type WizardListingType = Extract<ListingType, "product" | "brand" | "website" | "app" | "service">;
type WizardStep = 1 | 2 | 3;

interface ListingDetails {
  displayName: string;
  brandName: string;
  categorySlug: string;
  subcategorySlug: string;
  shortDescription: string;
  destination: string;
  priceInr: string;
  instagramUrl: string;
  amazonUrl: string;
  flipkartUrl: string;
  websiteUrl: string;
  submitterEmail: string;
}

interface UploadResponse {
  path?: string;
  url?: string;
  error?: string;
}

const listingTypeOptions: ReadonlyArray<{
  value: WizardListingType;
  label: string;
  description: string;
}> = [
  { value: "product", label: "Product", description: "A physical or digital product with a destination link." },
  { value: "brand", label: "Brand", description: "A company or consumer brand competing for attention." },
  { value: "website", label: "Website", description: "A public website, publication or internet property." },
  { value: "app", label: "App", description: "A mobile app, SaaS product or software tool." },
  { value: "service", label: "Service", description: "An agency, professional service or independent offering." },
];

const initialDetails: ListingDetails = {
  displayName: "",
  brandName: "",
  categorySlug: "",
  subcategorySlug: "",
  shortDescription: "",
  destination: "",
  priceInr: "",
  instagramUrl: "",
  amazonUrl: "",
  flipkartUrl: "",
  websiteUrl: "",
  submitterEmail: "",
};

export interface SubmitListingWizardProps {
  categories: Category[];
  subcategories: Subcategory[];
  minimumBidInr: number;
  top50TargetInr: number;
  top10TargetInr: number;
  top1TargetInr: number;
  className?: string;
}

function formatWholeInr(amount: number) {
  return formatMoney(unitsToMinor(amount));
}

export function SubmitListingWizard({
  categories,
  subcategories,
  minimumBidInr,
  top50TargetInr,
  top10TargetInr,
  top1TargetInr,
  className = "",
}: SubmitListingWizardProps) {
  const stepHeadingRef = useRef<HTMLLegendElement>(null);
  const [step, setStep] = useState<WizardStep>(1);
  const [listingType, setListingType] = useState<WizardListingType>("product");
  const [details, setDetails] = useState<ListingDetails>(initialDetails);
  const [primaryImage, setPrimaryImage] = useState<File | null>(null);
  const [targetInr, setTargetInr] = useState(String(minimumBidInr));
  const [status, setStatus] = useState<"idle" | "uploading" | "submitting" | "checkout" | "error">("idle");
  const [message, setMessage] = useState("");
  const [checkout, setCheckout] = useState<RazorpayCheckoutDetails | null>(null);

  useEffect(() => {
    stepHeadingRef.current?.focus();
  }, [step]);

  const isProduct = listingType === "product";
  const activeCategories = categories.filter((category) => (
    category.active
    && (!isProduct || subcategories.some((subcategory) => subcategory.active && subcategory.categoryId === category.id))
  ));
  const selectedCategory = activeCategories.find((category) => category.slug === details.categorySlug);
  const availableSubcategories = subcategories.filter(
    (subcategory) => subcategory.active && (!selectedCategory || subcategory.categoryId === selectedCategory.id),
  );
  const targetAmountInr = Number(targetInr);
  const targetIsValid = Number.isSafeInteger(targetAmountInr) && targetAmountInr >= minimumBidInr;
  const selectedTypeLabel = listingTypeOptions.find((option) => option.value === listingType)?.label || "Listing";
  const rankTargets = [
    { key: "minimum", label: "Minimum bid", amount: minimumBidInr },
    { key: "top-50", label: "Estimated top 50", amount: top50TargetInr },
    { key: "top-10", label: "Estimated top 10", amount: top10TargetInr },
    { key: "top-1", label: "Estimated #1", amount: top1TargetInr },
  ] as const;

  function updateDetail<Key extends keyof ListingDetails>(key: Key, value: ListingDetails[Key]) {
    setDetails((current) => ({ ...current, [key]: value }));
  }

  function chooseListingType(nextType: WizardListingType) {
    setListingType(nextType);
    if (nextType !== "product") setPrimaryImage(null);
    setCheckout(null);
    setMessage("");
  }

  function goToStep(nextStep: WizardStep) {
    setMessage("");
    setStep(nextStep);
  }

  function reviewDetails(event: React.MouseEvent<HTMLButtonElement>) {
    const form = event.currentTarget.form;
    if (form && !form.reportValidity()) return;
    goToStep(3);
  }

  async function uploadPrimaryImage(file: File) {
    const formData = new FormData();
    formData.set("file", file);
    const response = await fetch("/api/uploads/product-image", { method: "POST", body: formData });
    const payload = (await response.json().catch(() => ({}))) as UploadResponse;
    if (!response.ok) throw new Error(payload.error || "The primary image could not be uploaded.");
    if (!payload.path || !payload.url) throw new Error("The image upload did not return a usable location.");
    return { path: payload.path, url: payload.url };
  }

  async function submitListing(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!targetIsValid) {
      setStatus("error");
      setMessage(`Choose a whole-INR target of at least ${formatWholeInr(minimumBidInr)}.`);
      return;
    }

    setStatus(primaryImage ? "uploading" : "submitting");
    setCheckout(null);
    setMessage(primaryImage ? "Uploading the primary image…" : "Creating secure checkout…");

    try {
      const uploadedImage = primaryImage ? await uploadPrimaryImage(primaryImage) : null;
      setStatus("submitting");
      setMessage("Creating secure checkout…");

      const response = await fetch("/api/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingType,
          productName: details.displayName,
          brandName: isProduct ? details.brandName || undefined : undefined,
          categorySlug: details.categorySlug,
          subcategorySlug: details.subcategorySlug || undefined,
          shortDescription: details.shortDescription,
          productImagePath: uploadedImage?.path || undefined,
          productImageUrl: uploadedImage?.url || undefined,
          productUrl: isProduct ? details.destination : undefined,
          instagramUrl: isProduct ? details.instagramUrl || undefined : undefined,
          amazonUrl: isProduct ? details.amazonUrl || undefined : undefined,
          flipkartUrl: isProduct ? details.flipkartUrl || undefined : undefined,
          websiteUrl: isProduct ? details.websiteUrl || undefined : details.destination,
          price: isProduct && details.priceInr ? Number(details.priceInr) : undefined,
          bidTargetInr: targetAmountInr,
          email: details.submitterEmail,
        }),
      });
      const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
      if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : "The listing could not be submitted.");
      const createdCheckout = parseRazorpayCheckoutDetails(payload, { email: details.submitterEmail });
      setCheckout(createdCheckout);
      setStatus("checkout");
      setMessage("");
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "The listing could not be submitted.");
    }
  }

  return (
    <section className={`submit-listing-wizard${className ? ` ${className}` : ""}`} aria-label="Submit a listing">
      <ol className="submit-listing-wizard__steps" aria-label="Submission progress">
        {["What are you promoting?", "Make it discoverable", "Choose your move"].map((label, index) => {
          const itemStep = (index + 1) as WizardStep;
          return (
            <li
              key={label}
              className={itemStep === step ? "is-current" : itemStep < step ? "is-complete" : ""}
              aria-current={itemStep === step ? "step" : undefined}
            >
              <span aria-hidden="true">{itemStep}</span>
              {label}
            </li>
          );
        })}
      </ol>

      <form className="submit-listing-wizard__form" onSubmit={submitListing} aria-busy={status === "uploading" || status === "submitting"}>
        {step === 1 ? (
          <fieldset className="submit-listing-wizard__type-step">
            <legend ref={stepHeadingRef} tabIndex={-1}>01 — What are you promoting?</legend>
            <div className="submit-listing-wizard__type-grid">
              {listingTypeOptions.map((option) => (
                <label key={option.value} className="submit-listing-wizard__type-option">
                  <input
                    type="radio"
                    name="listingType"
                    value={option.value}
                    checked={listingType === option.value}
                    onChange={() => chooseListingType(option.value)}
                  />
                  <strong>{option.label}</strong>
                  <span>{option.description}</span>
                </label>
              ))}
            </div>
            <div className="submit-listing-wizard__navigation">
              <button className="submit-listing-wizard__primary-action" type="button" onClick={() => goToStep(2)}>
                Build My Listing →
              </button>
            </div>
          </fieldset>
        ) : null}

        {step === 2 ? (
          <fieldset className="submit-listing-wizard__details-step">
            <legend ref={stepHeadingRef} tabIndex={-1}>02 — Make it discoverable</legend>
            <div className="submit-listing-wizard__field-grid">
              <label className="submit-listing-wizard__field">
                <span>{isProduct ? "Product name" : `${selectedTypeLabel} name`}</span>
                <input
                  value={details.displayName}
                  onChange={(event) => updateDetail("displayName", event.target.value)}
                  autoComplete="organization"
                  minLength={2}
                  maxLength={120}
                  required
                />
              </label>

              {isProduct ? (
                <label className="submit-listing-wizard__field">
                  <span>Brand</span>
                  <input
                    value={details.brandName}
                    onChange={(event) => updateDetail("brandName", event.target.value)}
                    autoComplete="organization"
                  />
                </label>
              ) : null}

              <label className="submit-listing-wizard__field">
                <span>Category</span>
                <select
                  aria-label="Category"
                  value={details.categorySlug}
                  onChange={(event) => {
                    updateDetail("categorySlug", event.target.value);
                    updateDetail("subcategorySlug", "");
                  }}
                  required
                >
                  <option value="">Choose a category</option>
                  {activeCategories.map((category) => (
                    <option key={category.id} value={category.slug}>{category.name}</option>
                  ))}
                </select>
              </label>

              <label className="submit-listing-wizard__field">
                <span>Subcategory</span>
                <select
                  aria-label="Subcategory"
                  value={details.subcategorySlug}
                  onChange={(event) => updateDetail("subcategorySlug", event.target.value)}
                  required={isProduct}
                  disabled={!details.categorySlug}
                >
                  <option value="">Choose a subcategory</option>
                  {availableSubcategories.map((subcategory) => (
                    <option key={subcategory.id} value={subcategory.slug}>{subcategory.name}</option>
                  ))}
                </select>
              </label>

              <label className="submit-listing-wizard__field submit-listing-wizard__field--wide">
                <span>Short description</span>
                <textarea
                  value={details.shortDescription}
                  onChange={(event) => updateDetail("shortDescription", event.target.value)}
                  minLength={10}
                  maxLength={280}
                  rows={4}
                  required
                />
                <small>{details.shortDescription.length}/280 characters</small>
              </label>

              <label className="submit-listing-wizard__field submit-listing-wizard__field--wide">
                <span>Primary image{isProduct ? " (required)" : " (optional)"}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  required={isProduct && !primaryImage}
                  onChange={(event) => setPrimaryImage(event.target.files?.[0] || null)}
                  aria-describedby="submit-listing-image-help"
                />
                <small id="submit-listing-image-help">JPEG, PNG or WEBP. Product images should be clear and preferably 1:1 or 4:5.</small>
                {primaryImage ? <small className="submit-listing-wizard__selected-file">Selected: {primaryImage.name}</small> : null}
              </label>

              <label className="submit-listing-wizard__field submit-listing-wizard__field--wide">
                <span>{isProduct ? "Product URL" : "Destination URL"}</span>
                <input
                  type="url"
                  value={details.destination}
                  onChange={(event) => updateDetail("destination", event.target.value)}
                  placeholder="https://example.com"
                  autoComplete="url"
                  required
                />
              </label>

              {isProduct ? (
                <>
                  <label className="submit-listing-wizard__field">
                    <span>Optional price</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      inputMode="numeric"
                      value={details.priceInr}
                      onChange={(event) => updateDetail("priceInr", event.target.value)}
                      placeholder="500"
                    />
                  </label>
                  <label className="submit-listing-wizard__field">
                    <span>Optional Instagram</span>
                    <input type="url" value={details.instagramUrl} onChange={(event) => updateDetail("instagramUrl", event.target.value)} placeholder="https://instagram.com/…" />
                  </label>
                  <label className="submit-listing-wizard__field">
                    <span>Optional Amazon</span>
                    <input type="url" value={details.amazonUrl} onChange={(event) => updateDetail("amazonUrl", event.target.value)} placeholder="https://amazon.com/…" />
                  </label>
                  <label className="submit-listing-wizard__field">
                    <span>Optional Flipkart</span>
                    <input type="url" value={details.flipkartUrl} onChange={(event) => updateDetail("flipkartUrl", event.target.value)} placeholder="https://flipkart.com/…" />
                  </label>
                  <label className="submit-listing-wizard__field submit-listing-wizard__field--wide">
                    <span>Optional website</span>
                    <input type="url" value={details.websiteUrl} onChange={(event) => updateDetail("websiteUrl", event.target.value)} placeholder="https://brand.example" />
                  </label>
                </>
              ) : null}

              <label className="submit-listing-wizard__field submit-listing-wizard__field--wide">
                <span>Email</span>
                <input
                  aria-label="Email"
                  type="email"
                  value={details.submitterEmail}
                  onChange={(event) => updateDetail("submitterEmail", event.target.value)}
                  autoComplete="email"
                  required
                />
                <small>Used to prefill secure checkout and send listing-status updates. It is not shown publicly.</small>
              </label>
            </div>

            <div className="submit-listing-wizard__navigation">
              <button className="submit-listing-wizard__secondary-action" type="button" onClick={() => goToStep(1)}>Back</button>
              <button className="submit-listing-wizard__primary-action" type="button" onClick={reviewDetails}>Choose My Position →</button>
            </div>
          </fieldset>
        ) : null}

        {step === 3 ? (
          <fieldset className="submit-listing-wizard__bid-step">
            <legend ref={stepHeadingRef} tabIndex={-1}>03 — Choose your move · 04 — Review &amp; enter</legend>
            <div className="submit-listing-wizard__rank-targets" aria-label="Suggested bid targets">
              {rankTargets.map((target) => (
                <button
                  key={target.key}
                  className="submit-listing-wizard__rank-target"
                  type="button"
                  aria-pressed={targetInr === String(target.amount)}
                  onClick={() => setTargetInr(String(target.amount))}
                >
                  <span>{target.label}</span>
                  <strong>{formatWholeInr(target.amount)}</strong>
                </button>
              ))}
            </div>

            <label className="submit-listing-wizard__custom-bid">
              <span>Custom sponsored target ({process.env.NEXT_PUBLIC_BID_CURRENCY || "INR"})</span>
              <input
                type="number"
                min={minimumBidInr}
                step="1"
                inputMode="numeric"
                value={targetInr}
                onChange={(event) => setTargetInr(event.target.value)}
                required
              />
            </label>

            <dl className="submit-listing-wizard__review">
              <div><dt>Listing type</dt><dd>{selectedTypeLabel}</dd></div>
              <div><dt>Name</dt><dd>{details.displayName}</dd></div>
              <div><dt>Destination</dt><dd>{details.destination}</dd></div>
              <div><dt>Email</dt><dd>{details.submitterEmail}</dd></div>
              <div><dt>Your move</dt><dd>{targetIsValid ? formatWholeInr(targetAmountInr) : "Choose a valid amount"}</dd></div>
            </dl>

            <p className="submit-listing-wizard__rank-disclosure">
              The board can move before payment completes. No position is reserved until your move is confirmed.
            </p>

            {checkout ? (
              <RazorpayBidCheckout
                key={checkout.paymentId}
                checkout={checkout}
                autoOpen
                buttonClassName="submit-listing-wizard__primary-action"
                buttonLabel={`Make My Move · ${formatMoney(checkout.amount)}`}
              />
            ) : (
              <div className="submit-listing-wizard__navigation">
                <button className="submit-listing-wizard__secondary-action" type="button" onClick={() => goToStep(2)} disabled={status === "uploading" || status === "submitting"}>Back</button>
                <button className="submit-listing-wizard__primary-action" type="submit" disabled={!targetIsValid || status === "uploading" || status === "submitting"}>
                  {status === "uploading" ? "Uploading image…" : status === "submitting" ? "Preparing your move…" : `Enter the Board · ${formatWholeInr(targetAmountInr)}`}
                </button>
              </div>
            )}
          </fieldset>
        ) : null}

        {message ? (
          <p className={`submit-listing-wizard__message submit-listing-wizard__message--${status}`} role={status === "error" ? "alert" : "status"}>
            {message}
          </p>
        ) : null}
      </form>
    </section>
  );
}
