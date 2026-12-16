/**
 * The School of Biodiversity curriculum, transcribed from the office's
 * "PIGD SCHOOL OF BIODIVERSITY CURRICULUM — Final Draft" Word document.
 * `scripts/import-curriculum.ts` upserts these as shared-syllabus modules
 * (`cohortId: null`) keyed by position, so the import is re-runnable and never
 * overwrites an instructor assignment or a local edit to other fields.
 */
export const CURRICULUM = [
  {
    position: 1,
    title: "Introduction to Biodiversity and Global Changes",
    short: "Introduction",
    icon: "dna",
    facilitator: "To be assigned",
    summary:
      "What is biodiversity, and why does it matter to your life? You will learn about plants, animals, and ecosystems, and hear how different cultures understand nature.",
    topics: ["Biogeography", "Biocultural diversity", "Drivers of global change"],
    outcomes: [
      "Differentiate genetic, species, and ecosystem diversity",
      "Explain ecosystem services",
      "Compare scientific and Traditional Ecological Knowledge",
    ],
    teach: ["Biogeography, biocultural diversity, drivers of global change."],
    activities: [
      "Multilingual glossary activity: learners define 10 key terms in English and in one other language they speak. Provide a plain-language handout + audio summary.",
    ],
    isAssessment: false,
  },
  {
    position: 2,
    title: "Biodiversity: Key Challenges and Success Stories",
    short: "Challenges & stories",
    icon: "bird",
    facilitator: "To be assigned",
    summary:
      "Why is nature disappearing, and who is already fixing it? You will look at real stories from around the world, mangroves, wetlands, forests, grasslands, islands, and cities, and learn what works.",
    topics: [
      "Habitat loss",
      "Overexploitation",
      "Invasive species",
      "Pollution",
      "Climate change",
    ],
    outcomes: [
      "Analyze the 5 IPBES drivers using international cases",
      "Evaluate why interventions succeed or fail",
    ],
    teach: ["Habitat loss, overexploitation, invasive species, pollution, climate change."],
    activities: [
      "Case-study jigsaw: groups analyze one mangrove case, one wetland case, and one community success story led by women / youth / Indigenous Peoples and local communities, each from a different region of the world.",
    ],
    isAssessment: false,
  },
  {
    position: 3,
    title: "Sustainable Practices for Integrating Conservation into Daily Life",
    short: "Daily life",
    icon: "sprout",
    facilitator: "To be assigned",
    summary:
      "What can you actually do at home, in school, or at work? You will create your own 7-day sustainable living plan that fits your life and your budget.",
    topics: ["Circular economy", "One Health", "Sustainable consumption"],
    outcomes: [
      "Audit household water, energy, food, waste",
      "Design a context-appropriate 7-day plan",
    ],
    teach: ["Circular economy, One Health, sustainable consumption."],
    activities: [
      "Learners build a personal plan for their real context — home, dormitory, apartment, farm, or workplace. Include low-cost, low-mobility options.",
    ],
    isAssessment: false,
  },
  {
    position: 4,
    title: "Threats to Biodiversity and Conservation",
    short: "Threats & ethics",
    icon: "climate",
    facilitator: "To be assigned",
    summary:
      "Is conservation always fair? You will debate real dilemmas and decide what is right when protecting nature affects people.",
    topics: [
      "Distributive and procedural justice",
      "Land tenure",
      "Human-wildlife conflict",
      "Exclusionary conservation",
    ],
    outcomes: [
      "Apply anthropocentrism, biocentrism, and justice frameworks",
      "Defend an ethical position on a real dilemma",
    ],
    teach: [
      "Distributive and procedural justice, land tenure, human-wildlife conflict, exclusionary conservation.",
    ],
    activities: [
      "Structured debate + position paper on an international case — displacement for protected areas, benefit-sharing, or genetic resources.",
    ],
    isAssessment: false,
  },
  {
    position: 5,
    title: "Conservation Policies and Frameworks",
    short: "Policy & frameworks",
    icon: "policy",
    facilitator: "To be assigned",
    summary:
      "How do global policies, agreements and frameworks lead to local and global action? You will learn about key conservation policies from different parts of the world and what these mean for your community.",
    topics: [
      "CBD and the Kunming-Montreal Framework",
      "SDGs",
      "CITES and Ramsar",
      "CEDAW / CRPD / UNDRIP linkages",
    ],
    outcomes: [
      "Trace policy from CBD / Kunming-Montreal Framework to a national biodiversity strategy and action plan in the learner's own country",
      "Explain FPIC and benefit-sharing in plain language",
    ],
    teach: [
      "CBD, Kunming-Montreal Framework, SDGs, CITES, Ramsar, CEDAW / CRPD / UNDRIP linkages.",
    ],
    activities: [
      "Role-play FPIC negotiation — community, company, government. Learners must reach a written agreement.",
    ],
    isAssessment: false,
  },
  {
    position: 6,
    title: "Fieldwork and Practical Conservation Activities",
    short: "Fieldwork",
    icon: "binocular",
    facilitator: "To be assigned",
    summary:
      "Let's go outside. You will identify species, collect data, and learn field methods, with roles for everyone, whatever your ability or mobility.",
    topics: [
      "Transects and quadrats",
      "Species identification",
      "Ethnobotanical documentation",
      "Inclusive field methods",
    ],
    outcomes: [
      "Apply transects, quadrats, species ID, and ethnobotanical documentation",
      "Collect valid data using inclusive methods",
    ],
    teach: ["Field methods, safety, ethics, citizen science."],
    activities: [
      "Fieldwork at an accessible local site chosen by the facilitator in the learner's own region. Rotate roles: ID, monitoring, interviews, photography, data recording. Use visual, audio, tactile methods. Provide seated roles and sign interpretation where needed.",
    ],
    isAssessment: false,
  },
  {
    position: 7,
    title: "Community Engagement and Advocacy Strategies",
    short: "Engagement & advocacy",
    icon: "books",
    facilitator: "To be assigned",
    summary:
      "How do you get people to care and act? You will build an engagement plan and create an advocacy message in a language and format your community will understand.",
    topics: [
      "Social-ecological systems",
      "Participatory action research",
      "Behaviour change",
      "Community media",
    ],
    outcomes: [
      "Map stakeholders",
      "Design a co-created engagement plan",
      "Produce advocacy in two formats",
    ],
    teach: [
      "Social-ecological systems, participatory action research, behaviour change, community media.",
    ],
    activities: [
      "Learners build a plan for a real community and produce 2 products — one formal version, one community version in a local language/radio / drama / visual format.",
    ],
    isAssessment: false,
  },
  {
    position: 8,
    title: "Exploring Career Opportunities in Conservation and Personal Development Skills",
    short: "Careers & development",
    icon: "certificate",
    facilitator: "To be assigned",
    summary:
      "Where do you fit in conservation? You will explore jobs in science, policy, media, education, business, and more, and build your CV and confidence.",
    topics: [
      "Conservation economy",
      "Science, policy, law and finance careers",
      "Education, media and technology careers",
      "Accessibility and reasonable accommodation",
    ],
    outcomes: [
      "Map 10+ conservation career pathways",
      "Develop CV and personal development plan",
      "Explain reasonable accommodation",
    ],
    teach: [
      "Conservation economy — science, policy, law, finance, education, media, tech, accessibility.",
    ],
    activities: [
      "Mentorship circles, CV clinic, mock interviews. Invite diverse speakers from different countries and sectors — journalist, policy officer, entrepreneur, disabled conservationist.",
    ],
    isAssessment: false,
  },
  {
    position: 9,
    title: "Evaluations, Reflection, and Project Presentations",
    short: "Capstone",
    icon: "data",
    facilitator: "To be assigned",
    summary:
      "Show what you have learned. You will present your own conservation project in the way that suits you best — talk, video, poster, or performance.",
    topics: ["Project evaluation", "Science communication", "Peer review", "Reflective practice"],
    outcomes: [
      "Evaluate a project on rigour, relevance, and ethics",
      "Communicate findings to diverse audiences",
      "Reflect on personal growth",
    ],
    teach: ["Project evaluation, science communication, peer review, reflective practice."],
    activities: [
      "Capstone presentations — oral, written, video, poster, or performance, in English or a local language. Peer review using 3-criteria rubric: scientific rigour, community relevance, ethical inclusivity.",
    ],
    isAssessment: true,
  },
] as const;
