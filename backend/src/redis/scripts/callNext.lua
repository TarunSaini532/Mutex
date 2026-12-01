-- KEYS[1]: panel:{panelId}
-- ARGV[1]: interviewerId

local panelKey = KEYS[1]
local interviewerId = ARGV[1]

-- 1. Check if panel is idle
local status = redis.call('HGET', panelKey, 'status')
if status ~= 'idle' then
    return nil
end

-- 2. Get role and round for the panel
local role = redis.call('HGET', panelKey, 'role')
local round = redis.call('HGET', panelKey, 'round')

if not role or not round then
    return nil
end

-- 3. Fetch up to 10 students from the front of the queue
-- O(k)=10 is a deliberate bound on Lua script runtime to avoid blocking Redis's single execution thread.
-- Trade-off: If all 10 candidates at the front of the queue have already been interviewed by this
-- interviewer, the script returns nil. In multi-panel rounds, other panels concurrently drain those
-- students; in single-panel rounds, this causes starvation/idling until coordinator manualOverride intervenes.
local queueKey = 'waiting:' .. role .. ':' .. round
local members = redis.call('ZRANGE', queueKey, 0, 9)

if not members or #members == 0 then
    -- Queue is empty
    return nil
end

local assignedStudent = nil
for i=1, #members do
    local studentId = members[i]
    local seenKey = 'student:' .. studentId .. ':seenBy'
    local hasSeen = redis.call('SISMEMBER', seenKey, interviewerId)
    if hasSeen == 0 then
        assignedStudent = studentId
        break
    end
end

if not assignedStudent then
    return nil -- No eligible student in the scanned window
end

-- 4. Mark panel as busy and assign student
redis.call('ZREM', queueKey, assignedStudent)
redis.call('HSET', panelKey, 'status', 'busy', 'currentStudentId', assignedStudent)

return assignedStudent
