/** Fails the test when a set-up write was not saved: `tracker.write` answers so and never rejects. */
export async function seedSaved(writing: Promise<{ readonly saved: boolean }>): Promise<void> {
  const { saved } = await writing;
  if (!saved) throw new Error('test seed was not saved');
}
