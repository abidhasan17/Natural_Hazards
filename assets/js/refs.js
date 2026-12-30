// Every reference the site cites, in one place. Each was checked against the publisher,
// the agency or the dataset's own metadata before it went in.

import { el } from "./state.js";

const doi = d => "https://doi.org/" + d;
export const REFS = {
  ibtracs: { text: "Gahtan, J., K. R. Knapp, C. J. Schreck, H. J. Diamond, J. P. Kossin and M. C. Kruk, 2024: International Best Track Archive for Climate Stewardship (IBTrACS) Project, Version 4r01. NOAA National Centers for Environmental Information.", url: doi("10.25921/82ty-9e16") },
  ibtracsPaper: { text: "Knapp, K. R., M. C. Kruk, D. H. Levinson, H. J. Diamond and C. J. Neumann, 2010: The International Best Track Archive for Climate Stewardship (IBTrACS): Unifying tropical cyclone best track data. Bulletin of the American Meteorological Society, 91, 363–376.", url: doi("10.1175/2009BAMS2755.1") },
  hurdat: { text: "Landsea, C. W., and J. L. Franklin, 2013: Atlantic hurricane database uncertainty and presentation of a new database format. Monthly Weather Review, 141, 3576–3592.", url: doi("10.1175/MWR-D-12-00254.1") },
  undercount: { text: "Landsea, C. W., G. A. Vecchi, L. Bengtsson and T. R. Knutson, 2010: Impact of duration thresholds on Atlantic tropical cyclone counts. Journal of Climate, 23, 2508–2519.", url: doi("10.1175/2009JCLI3034.1") },
  gridsat: { text: "Knapp, K. R., and NOAA CDR Program, 2014: NOAA Climate Data Record (CDR) of Gridded Satellite Data from ISCCP B1 (GridSat-B1) 11 micron Brightness Temperature, Version 2. NOAA National Centers for Environmental Information.", url: doi("10.7289/V59P2ZKR") },
  gridsatPaper: { text: "Knapp, K. R., and Coauthors, 2011: Globally gridded satellite observations for climate studies. Bulletin of the American Meteorological Society, 92, 893–907.", url: doi("10.1175/2011BAMS3039.1") },
  gibs: { text: "Daily true-color imagery: we acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS).", url: "https://www.earthdata.nasa.gov/gibs" },
  eri: { text: "NOAA Emergency Response Imagery. National Geodetic Survey, Remote Sensing Division. Registry of Open Data on AWS.", url: "https://registry.opendata.aws/noaa-eri/" },
  ncei: { text: "NOAA National Centers for Environmental Information, 2025: U.S. Billion-Dollar Weather and Climate Disasters.", url: doi("10.25921/stkw-7w73") },
  nfip: { text: "Federal Emergency Management Agency (FEMA), OpenFEMA Dataset: NFIP Redacted Claims - v3. This product uses the Federal Emergency Management Agency's OpenFEMA API, but is not endorsed by FEMA. The Federal Government or FEMA cannot vouch for the data or analyses derived from these data after the data have been retrieved from the Agency's website(s).", url: "https://www.fema.gov/openfema-data-page/nfip-redacted-claims-v3" },
  holland: { text: "Holland, G. J., 1980: An analytic model of the wind and pressure profiles in hurricanes. Monthly Weather Review, 108, 1212–1218.", url: doi("10.1175/1520-0493(1980)108<1212:AAMOTW>2.0.CO;2") },
  lin: { text: "Lin, N., and D. Chavas, 2012: On hurricane parametric wind and applications in storm surge modeling. Journal of Geophysical Research: Atmospheres, 117, D09120.", url: doi("10.1029/2011JD017126") },
  zhang: { text: "Zhang, J. A., and E. W. Uhlhorn, 2012: Hurricane sea surface inflow angle and an observation-based parametric model. Monthly Weather Review.", url: doi("10.1175/MWR-D-11-00339.1") },
  willoughby: { text: "Willoughby, H. E., R. W. R. Darling and M. E. Rahn, 2006: Parametric representation of the primary hurricane vortex. Part II: A new family of sectionally continuous profiles. Monthly Weather Review, 134, 1102–1120.", url: doi("10.1175/MWR3106.1") },
  harper: { text: "Harper, B. A., J. D. Kepert and J. D. Ginger, 2010: Guidelines for converting between various wind averaging periods in tropical cyclone conditions. World Meteorological Organization, WMO/TD-No. 1555.", url: "https://www.systemsengineeringaustralia.com.au/download/WMO_TC_Wind_Averaging_27_Aug_2010.pdf" },
};
export const cite = r => [r.text + " ", el("a", { href: r.url }, r.url.replace("https://doi.org/", "doi:"))];
