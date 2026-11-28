with open('src/components/DateTimePickerModal.tsx', 'r') as f:
    c = f.read()

c = "import { translateTerm } from '../translations';\n" + c
c = c.replace(
    "export function DateTimePickerModal({ isOpen, onClose, onConfirm, initialDateTime, isDark }: DateTimePickerModalProps) {",
    "export function DateTimePickerModal({ isOpen, onClose, onConfirm, initialDateTime, isDark, language }: DateTimePickerModalProps) {"
)
c = c.replace(
    "{format(currentMonth, 'MMMM yyyy')}",
    "{currentMonth.toLocaleDateString(language, { month: 'long', year: 'numeric' })}"
)
old_week = """          {/* Weekday Row */}
          <div className="grid grid-cols-7 gap-1 mb-2 text-center text-xs font-bold text-slate-400">
            {dayNames.map((d, i) => (
              <div key={i} className="py-0.5">{d}</div>
            ))}
          </div>"""
new_week = """          {/* Weekday Row */}
          <div className="grid grid-cols-7 gap-1 mb-2 text-center text-xs font-bold text-slate-400">
            {days.slice(0, 7).map((d, i) => (
              <div key={i} className="py-0.5 uppercase">{d.toLocaleDateString(language, { weekday: 'narrow' })}</div>
            ))}
          </div>"""
c = c.replace(old_week, new_week)

c = c.replace("<label className=\"block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5\">\n              Time\n            </label>",
              "<label className=\"block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5\">\n              {translateTerm(language, 'Time') || 'Time'}\n            </label>")

c = c.replace(">Select Date & Time</h3>", ">{translateTerm(language, 'Select Date & Time')}</h3>")
c = c.replace(">Cancel</button>", ">{translateTerm(language, 'Cancel')}</button>")
c = c.replace(">Confirm</button>", ">{translateTerm(language, 'Confirm')}</button>")

with open('src/components/DateTimePickerModal.tsx', 'w') as f:
    f.write(c)
print("Updated DateTimePickerModal.tsx")
