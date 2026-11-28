with open('src/components/Reminders.tsx', 'r') as f:
    c = f.read()

c = c.replace("import { t } from '../translations';", "import { t, translateTerm } from '../translations';")

c = c.replace("if (isToday(d)) return 'Today';", "if (isToday(d)) return translateTerm(language, 'Today');")
c = c.replace("if (isSameDay(d, tomorrow)) return 'Tomorrow';", "if (isSameDay(d, tomorrow)) return translateTerm(language, 'Tomorrow');")
c = c.replace("return format(d, 'MMM d, yyyy');", "return d.toLocaleDateString(language, { month: 'short', day: 'numeric', year: 'numeric' });")
c = c.replace("const datePart = format(parsedDate, 'MMM d, yyyy');", "const datePart = parsedDate.toLocaleDateString(language, { month: 'short', day: 'numeric', year: 'numeric' });")

# Weekday row
old_days = """        {/* Days of Week Row: SU MO TU WE TH FR SA */}
        <div className="grid grid-cols-7 text-center mt-4 sm:mt-5 mb-2 text-xs font-bold tracking-wider text-slate-400">
          {['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].map(dayName => (
            <div key={dayName} className="py-1">
              {dayName}
            </div>
          ))}
        </div>"""
new_days = """        {/* Days of Week Row */}
        <div className="grid grid-cols-7 text-center mt-4 sm:mt-5 mb-2 text-xs font-bold tracking-wider text-slate-400">
          {calendarDays.slice(0, 7).map((d, i) => (
            <div key={i} className="py-1 uppercase">
              {d.toLocaleDateString(language, { weekday: 'narrow' })}
            </div>
          ))}
        </div>"""
c = c.replace(old_days, new_days)

# Reminders headers
old_header = """            {filterMode === 'selected' 
              ? `${isToday(selectedDate) ? 'Today' : format(selectedDate, 'EEEE')}, ${format(selectedDate, 'MMM d')} (${dateReminders.length})` 
              : `All Reminders (${reminders.length})`}"""
new_header = """            {filterMode === 'selected' 
              ? `${isToday(selectedDate) ? translateTerm(language, 'Today') : selectedDate.toLocaleDateString(language, { weekday: 'long', month: 'short', day: 'numeric' })} (${dateReminders.length})` 
              : `${translateTerm(language, 'All Reminders')} (${reminders.length})`}"""
c = c.replace(old_header, new_header)

old_today_tab = "<span>{isToday(selectedDate) ? 'Today' : format(selectedDate, 'MMM d')} ({dateReminders.length})</span>"
new_today_tab = "<span>{isToday(selectedDate) ? translateTerm(language, 'Today') : selectedDate.toLocaleDateString(language, { month: 'short', day: 'numeric' })} ({dateReminders.length})</span>"
c = c.replace(old_today_tab, new_today_tab)

c = c.replace("<span>All ({reminders.length})</span>", "<span>{translateTerm(language, 'All')} ({reminders.length})</span>")

old_empty = "{filterMode === 'all' ? 'No reminders yet. Tap + to add one!' : 'No reminders for this date'}"
new_empty = "{filterMode === 'all' ? translateTerm(language, 'No reminders yet. Tap + to add one!') : translateTerm(language, 'No reminders for this date')}"
c = c.replace(old_empty, new_empty)

old_view_all = "View all reminders ({reminders.length})"
new_view_all = "{translateTerm(language, 'View all reminders')} ({reminders.length})"
c = c.replace(old_view_all, new_view_all)

# Developed by RK
c = c.replace("Developed by RK", "{t(language, 'app.developed_by') || 'Developed by RK'}")

# Modal
c = c.replace("{editingReminder ? 'Edit Reminder' : 'New Reminder'}", "{editingReminder ? translateTerm(language, 'Edit Reminder') : translateTerm(language, 'Add Reminder')}")
c = c.replace('placeholder="Task name..."', 'placeholder={translateTerm(language, "Task name...")}')
c = c.replace("{displayDateTime || 'Select Date & Time'}", "{displayDateTime || translateTerm(language, 'Select Date & Time')}")
c = c.replace("<span>{editingReminder ? 'Save Reminder' : 'Add Reminder'}</span>", "<span>{editingReminder ? translateTerm(language, 'Save Changes') : translateTerm(language, 'Add Reminder')}</span>")

with open('src/components/Reminders.tsx', 'w') as f:
    f.write(c)
print("Updated Reminders.tsx successfully")
