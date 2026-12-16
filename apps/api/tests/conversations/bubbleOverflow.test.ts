import { describe, it, expect } from 'vitest';
import { StreamingChatService } from '../../src/modules/conversations/services/streamingChat.service.js';

/**
 * Seen in a local eval (Nandini): a sentence the model split over lines was sent cut off ("sach bolun? raat",
 * "mujhe pata hi tha tum") because only the first two lines became texts. The rest now joins the last text.
 */
const svc = StreamingChatService as unknown as {
  splitBubbles: (t: string) => string[];
  polishBubbles: (b: string[], s: { mode: string; maxBubbles: number; maxBubbleChars: number }) => string[];
};
const casual = { mode: 'casual', maxBubbles: 2, maxBubbleChars: 110 };
const polish = (t: string) => svc.polishBubbles(svc.splitBubbles(t), casual);

describe('a reply with more lines than texts allowed', () => {
  it('keeps the end of a sentence split over lines', () => {
    expect(polish('arre wah! 🥳\nmujhe pata hi tha tum\ncrack kar loge')).toEqual(['arre wah! 🥳', 'mujhe pata hi tha tum crack kar loge']);
    expect(polish('oho, jealous? 😄 [[next]] sach bolun? raat [[next]] ko balcony wali baatein sabko nahi batati')[1]).toBe(
      'sach bolun? raat ko balcony wali baatein sabko nahi batati',
    );
  });

  it('still keeps texts short: a long overflow is dropped, not glued on', () => {
    const long = 'ye ek bahut lambi line hai jo kabhi khatam hi nahi hoti, '.repeat(4).trim();
    const out = polish(`hii\nkaise ho?\n${long}`);
    expect(out).toEqual(['hii', 'kaise ho?']);
  });

  it('leaves replies within the limit alone', () => {
    expect(polish('hii\nkaise ho?')).toEqual(['hii', 'kaise ho?']);
  });
});
