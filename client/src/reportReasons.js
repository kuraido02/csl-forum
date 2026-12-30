// The six reasons the server accepts. value goes to the server, label is for people.
export const REASONS = [
  { value: "spam", label: "Spam", hint: "Ads, repeated posts or unwanted links" },
  { value: "harassment", label: "Harassment or bullying", hint: "Insults, threats or picking on someone" },
  { value: "inappropriate", label: "Inappropriate content", hint: "Not suitable for a school forum" },
  { value: "misinformation", label: "Misinformation", hint: "False or misleading information" },
  { value: "off_topic", label: "Off-topic", hint: "Does not belong here" },
  { value: "other", label: "Something else", hint: "Tell us more below" },
];

// "off_topic" -> "Off-topic"
export function reasonLabel(value) {
  const found = REASONS.find((r) => r.value === value);
  return found ? found.label : value;
}