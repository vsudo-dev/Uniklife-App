/**
 * Dynamic, time-aware & randomized inspiring greetings for Uniklife startup splash.
 */

export type LaunchGreeting = {
  title: string;
  subtitle: string;
  badge: string;
};

const GUEST_GREETINGS: { title: string; subtitles: string[]; badge: string }[] = [
  {
    title: "India's Business Operating System",
    subtitles: [
      "Empowering next-gen entrepreneurs",
      "Your high-trust business network",
      "Connecting verified enterprises",
    ],
    badge: "BUSINESS OS",
  },
  {
    title: "Connect. Collaborate. Scale.",
    subtitles: [
      "Building the future of Indian commerce",
      "Where ambitious founders unite",
      "High-trust trade and networking",
    ],
    badge: "ENTERPRISE",
  },
  {
    title: "Powering Modern Enterprise",
    subtitles: [
      "Smart B2B discovery and dealflow",
      "Join thousands of growing businesses",
      "Your gateway to scalable connections",
    ],
    badge: "VERIFIED",
  },
];

const MEMBER_SUBTITLES = [
  "Connecting high-trust business leaders",
  "Curating high-value opportunities for you",
  "Syncing your verified network pulse",
  "Your business ecosystem is active",
  "Unlocking new commerce leads today",
  "Accelerating your business growth",
  "Restoring your personalized workspace",
];

const MEMBER_BADGES = [
  "PRO NETWORK",
  "VERIFIED BUSINESS",
  "EXECUTIVE SUITE",
  "ACTIVE ENTERPRISE",
  "BUSINESS OS",
];

export function getRandomGreeting(rawName?: string | null): LaunchGreeting {
  const name = rawName ? rawName.trim().split(/\s+/)[0] : "";
  const randomPick = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

  if (!name || name.toLowerCase() === "you") {
    const template = randomPick(GUEST_GREETINGS);
    return {
      title: template.title,
      subtitle: randomPick(template.subtitles),
      badge: template.badge,
    };
  }

  const hour = new Date().getHours();
  let timeGreeting: string;

  if (hour >= 4 && hour < 12) {
    const morningGreetings = [
      `Good morning, ${name} ✨`,
      `Rise & build, ${name} ☀️`,
      `Ready to scale, ${name}? 🚀`,
      `Great morning, ${name} 💼`,
    ];
    timeGreeting = randomPick(morningGreetings);
  } else if (hour >= 12 && hour < 17) {
    const afternoonGreetings = [
      `Good afternoon, ${name} ⚡`,
      `Welcome back, ${name} 💼`,
      `Keep conquering, ${name} 🚀`,
      `Great to see you, ${name} 🌟`,
    ];
    timeGreeting = randomPick(afternoonGreetings);
  } else if (hour >= 17 && hour < 22) {
    const eveningGreetings = [
      `Good evening, ${name} 🌙`,
      `Welcome back, ${name} ✨`,
      `Reviewing today's wins, ${name} 📈`,
      `Evening, ${name} 💼`,
    ];
    timeGreeting = randomPick(eveningGreetings);
  } else {
    const nightGreetings = [
      `Working late, ${name}? 🌙`,
      `Welcome back, ${name} ✨`,
      `Night owl mode, ${name} 🚀`,
      `Great to see you, ${name} 💼`,
    ];
    timeGreeting = randomPick(nightGreetings);
  }

  return {
    title: timeGreeting,
    subtitle: randomPick(MEMBER_SUBTITLES),
    badge: randomPick(MEMBER_BADGES),
  };
}
