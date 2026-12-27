const features = [
  {
    num: "01",
    title: "15 Curated ML Guides Built-in",
    desc: "Grounded with BM25 retrieval over curated machine learning guides covering preprocessing, modeling, and evaluation.",
  },
  {
    num: "02",
    title: "Zero AI Experience Needed",
    desc: "Works even if you have no AI or ML background. The assistant guides you through dataset analysis and model choices.",
  },
  {
    num: "03",
    title: "No AI Engineer Required",
    desc: "Upload a CSV or Excel file and export structured Jupyter (.ipynb) notebooks ready to run locally or in Colab.",
  },
];

export function FeaturesSection() {
  return (
    <section
      id="features"
      className="scroll-mt-20 bg-background px-4 py-20 sm:px-6 md:py-28 lg:px-12"
    >
      <div className="mx-auto max-w-6xl">
        <div className="mb-14 max-w-xl sm:mb-16 md:mb-20">
          <span className="text-xs font-medium uppercase tracking-[0.2em] text-primary">
            Features
          </span>

          <h2 className="mt-4 text-3xl font-light tracking-tight sm:text-4xl md:text-5xl">
            Build AI notebooks
            <br />
            <span className="font-medium">without complexity</span>
          </h2>
        </div>

        <div className="grid gap-10 sm:gap-12 md:grid-cols-3 md:gap-10">
          {features.map((item) => (
            <div key={item.num} className="group">
              <span className="text-2xl font-mono text-primary/60">
                {item.num}
              </span>

              <h3 className="mt-3 text-lg font-medium tracking-tight transition-colors group-hover:text-primary sm:text-xl">
                {item.title}
              </h3>

              <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
