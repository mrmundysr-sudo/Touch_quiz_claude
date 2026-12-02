// First launch: what the app is and what stays on the phone (no permission is requested here).
import { h } from '../ui/dom.js';
import { sheet, bigButton } from '../ui/widgets.js';
export function welcome(ctx) {
  sheet({ label: 'Welcome to Touch Quiz', onClose: () => { ctx.prefs.welcomed = true; }, content: (close) => h('div', { class: 'sheet-col welcome', 'data-testid': 'welcome' },
    h('h2', { class: 'sheet-title', style: 'font-size:1.6em' }, 'Welcome to Touch Quiz'),
    h('p', { class: 'note' }, 'Turn your own material into flashcards and quizzes. Photograph a textbook page, add a PDF or web page, or paste text, then touch the parts that are questions and answers.'),
    h('p', { class: 'note' }, 'Everything stays on this phone. There are no accounts and nothing is uploaded. Your phone will only ask for the camera or photos when you choose to use them.'),
    bigButton('Get started', close, { testid: 'welcome-ok' })) });
}
