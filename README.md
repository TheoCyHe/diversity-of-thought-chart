# What a viral chart can't tell you about diversity of thought

A short interactive explainer about a widely shared chart of Democrats' and Republicans' political views, and how the picture changes with the questions asked. Made for EDST 1235 at Yale.

The page is static (HTML, CSS, JavaScript; charts drawn with [D3](https://d3js.org)). The page's text is in `content/content.md`.

## Data sources and credits

- **Original study and data:** Lüders, A., Carpentras, D., & Quayle, M. (2024). Attitude networks as intergroup realities: Using network-modelling to research attitude-identity relationships in polarized political contexts. *British Journal of Social Psychology*, 63(1), 37–51. https://doi.org/10.1111/bjso.12665. Data from the authors' OSF project (https://osf.io/345yv) and the ResIN R package (Warncke, Carpentras & Lüders; https://CRAN.R-project.org/package=ResIN).
- **Opening image:** `img/figure2b.png` is Figure 2(b) of that article, reproduced under its Creative Commons Attribution 4.0 licence (https://creativecommons.org/licenses/by/4.0/). Changes: cropped to panel (b), and the panel letter "(b)" removed.
- **Layout of the network pictures:** ForceAtlas2 (Jacomy, M., Venturini, T., Heymann, S., & Bastian, M., 2014, *PLOS ONE*, 9(6), e98679), the default layout of Gephi, at its default settings.
- **American National Election Studies (ANES)**, 2020 and 2024 Time Series Studies. www.electionstudies.org. These materials are based on work supported by the National Science Foundation and other funders listed in the ANES documentation.
- **General Social Survey (GSS)**, 1972–2024 cumulative file, NORC at the University of Chicago. https://gss.norc.org
- Libraries: D3 v7 (ISC license), marked v12 (MIT license), in `js/vendor/`.

## What's in `data/`

Only aggregate numbers: weighted answer shares by party, correlations between answer options, network node positions, and party-level summary measures. **No respondent-level survey data is included.** ANES and GSS data are available from their providers under their own terms.
