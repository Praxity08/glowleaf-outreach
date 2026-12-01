"use client";

// Same numbering as src/lib/manual.ts (not imported, so the spreadsheet library stays out of the browser bundle).
const creatorId = (i: number) => `C${String(i + 1).padStart(3, "0")}`;

export type ManualCreatorForm = {
  name: string;
  email: string;
  niche: string;
  standardFee: string;
  maxFee: string;
};
export type ManualForm = {
  campaign: string;
  product: string;
  deliverables: string;
  deadline: string;
  managerEmail: string;
  creators: ManualCreatorForm[];
};

export const emptyCreator = (): ManualCreatorForm => ({
  name: "",
  email: "",
  niche: "",
  standardFee: "",
  maxFee: "",
});
export const emptyManualForm = (): ManualForm => ({
  campaign: "",
  product: "",
  deliverables: "",
  deadline: "",
  managerEmail: "",
  creators: [emptyCreator()],
});

/** Enough filled in to be worth checking: the server does the real validation. */
export const manualReady = (f: ManualForm) =>
  f.campaign.trim() !== "" &&
  f.managerEmail.trim() !== "" &&
  f.creators.some((c) => c.email.trim() !== "");

export function ManualEntry({
  value,
  onChange,
  disabled,
}: {
  value: ManualForm;
  onChange: (f: ManualForm) => void;
  disabled?: boolean;
}) {
  const set = <K extends keyof ManualForm>(k: K, v: ManualForm[K]) =>
    onChange({ ...value, [k]: v });
  const setCreator = (i: number, k: keyof ManualCreatorForm, v: string) =>
    set(
      "creators",
      value.creators.map((c, j) => (j === i ? { ...c, [k]: v } : c)),
    );

  return (
    <fieldset className="manual" disabled={disabled}>
      <legend className="h3-label">Campaign</legend>
      <div className="fields2">
        <label className="field">
          Campaign name
          <input
            value={value.campaign}
            onChange={(e) => set("campaign", e.target.value)}
            placeholder="Glow Serum Launch"
            required
          />
        </label>
        <label className="field">
          <span>
            Product <span className="hint">optional</span>
          </span>
          <input
            value={value.product}
            onChange={(e) => set("product", e.target.value)}
            placeholder="Glow Serum"
          />
        </label>
        <label className="field">
          Deliverables
          <input
            value={value.deliverables}
            onChange={(e) => set("deliverables", e.target.value)}
            placeholder="1 Reel and 2 Stories"
          />
        </label>
        <label className="field">
          Posting deadline
          <input
            type="date"
            value={value.deadline}
            onChange={(e) => set("deadline", e.target.value)}
          />
        </label>
        <label className="field" style={{ gridColumn: "1 / -1" }}>
          <span>
            Manager email{" "}
            <span className="hint">gets escalations and the summary</span>
          </span>
          <input
            type="email"
            value={value.managerEmail}
            onChange={(e) => set("managerEmail", e.target.value)}
            placeholder="you@yourbrand.com"
            autoComplete="email"
          />
        </label>
      </div>

      <div className="manual-head">
        <span className="h3-label">Creators ({value.creators.length})</span>
        <span className="hint">
          Fees in ₹. Same deliverables and deadline for everyone.
        </span>
      </div>
      <ol className="creator-list">
        {value.creators.map((c, i) => (
          <li key={i} className="creator-card">
            <div className="creator-card-head">
              <span className="mono">
                {creatorId(i)} · INV-{String(i + 1).padStart(3, "0")}
              </span>
              {value.creators.length > 1 && (
                <button
                  type="button"
                  className="file-x"
                  aria-label={`Remove creator ${creatorId(i)}`}
                  onClick={() =>
                    set(
                      "creators",
                      value.creators.filter((_, j) => j !== i),
                    )
                  }
                >
                  ×
                </button>
              )}
            </div>
            <div className="fields2">
              <label className="field">
                Name
                <input
                  value={c.name}
                  onChange={(e) => setCreator(i, "name", e.target.value)}
                  placeholder="Riya Kapoor"
                />
              </label>
              <label className="field">
                Email
                <input
                  type="email"
                  value={c.email}
                  onChange={(e) => setCreator(i, "email", e.target.value)}
                  placeholder="riya@email.com"
                />
              </label>
            </div>
            <div className="fields3">
              <label className="field">
                Niche
                <input
                  value={c.niche}
                  onChange={(e) => setCreator(i, "niche", e.target.value)}
                  placeholder="Skincare"
                />
              </label>
              <label className="field">
                Standard fee
                <input
                  inputMode="numeric"
                  value={c.standardFee}
                  onChange={(e) => setCreator(i, "standardFee", e.target.value)}
                  placeholder="10000"
                />
              </label>
              <label className="field">
                Max fee
                <input
                  inputMode="numeric"
                  value={c.maxFee}
                  onChange={(e) => setCreator(i, "maxFee", e.target.value)}
                  placeholder="14000"
                />
              </label>
            </div>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="btn ghost small"
        style={{ alignSelf: "flex-start" }}
        onClick={() => set("creators", [...value.creators, emptyCreator()])}
      >
        + Add creator
      </button>
    </fieldset>
  );
}
