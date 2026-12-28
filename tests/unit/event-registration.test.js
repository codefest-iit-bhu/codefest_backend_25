import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getEvent, getTeams, isMember } from "../../controllers/events.js";
import { joinTeam } from "../../controllers/members.js";
import {
  createTeam,
  getMyTeams,
  nameAvailable,
} from "../../controllers/team.js";
import { errorMiddleware } from "../../middlewares/error.js";
import { Events } from "../../models/events.js";
import { Members } from "../../models/members.js";
import { Team } from "../../models/team.js";

// HaXplore in the restored local catalog. The deadline is test data.
const eventId = "4";
const teamName = "Test Team";
const teamCode = "TEST1";
const user = { _id: "local-user", role: "user" };
const request = {
  params: { eventId },
  body: { eventId, teamName, teamCode, name: teamName },
  user,
};

async function callController(controller, req = request) {
  const response = { status: 200, body: undefined };
  const res = {
    status(status) {
      response.status = status;
      return this;
    },
    json(body) {
      response.body = body;
      return this;
    },
  };
  await controller(req, res, (error) => errorMiddleware(error, req, res));
  return response;
}

function failure(status, error) {
  return { status, body: { success: false, error } };
}

describe("event registration controllers", () => {
  let event;
  let team;

  beforeEach(() => {
    event = {
      _id: "local-event",
      eventId,
      maxMembers: 3,
      registrations_open: true,
      eventDeadline: new Date(Date.now() + 60_000),
    };
    team = { _id: "local-team", event: event._id, teamName, teamCode };
    vi.spyOn(Events, "findOne").mockResolvedValue(event);
    vi.spyOn(Events, "findById").mockResolvedValue(event);
    vi.spyOn(Team, "findOne").mockResolvedValue(null);
    vi.spyOn(Team, "aggregate").mockResolvedValue([team]);
    vi.spyOn(Team, "create").mockResolvedValue(team);
    vi.spyOn(Members, "find").mockResolvedValue([]);
    vi.spyOn(Members, "findOne").mockResolvedValue(null);
    vi.spyOn(Members, "create").mockResolvedValue({});
  });

  afterEach(() => vi.restoreAllMocks());

  it.each([
    ["event detail", getEvent],
    ["membership", isMember],
    ["team creation", createTeam],
    ["name availability", nameAvailable],
    ["admin team list", getTeams],
  ])("%s returns 404 for an unknown event", async (_path, controller) => {
    Events.findOne.mockResolvedValue(null);
    const missingEventId = "6";
    const req = {
      ...request,
      params: { eventId: missingEventId },
      body: { ...request.body, eventId: missingEventId },
      user: { ...user, role: "admin" },
    };

    expect(await callController(controller, req)).toEqual(
      failure(404, "Event Not Found")
    );
    expect(Events.findOne).toHaveBeenCalledWith({ eventId: missingEventId });
  });

  it("returns 404 when a team code references an unknown event", async () => {
    Team.findOne.mockResolvedValue(team);
    Events.findById.mockResolvedValue(null);

    expect(await callController(joinTeam)).toEqual(
      failure(404, "Event Not Found")
    );
    expect(Members.create).not.toHaveBeenCalled();
  });

  it("serves the backend status and reports an open event as unregistered for a fresh account", async () => {
    const populate = vi.fn().mockResolvedValue(null);
    Members.findOne.mockReturnValue({ populate });

    expect(await callController(getEvent)).toEqual({
      status: 200,
      body: event,
    });
    expect(await callController(isMember)).toEqual({
      status: 200,
      body: { isMember: false },
    });
    expect(Members.findOne).toHaveBeenCalledWith({
      user: user._id,
      event: event._id,
    });
  });

  it.each([true, false])(
    "keeps membership and My Teams readable with registrations_open=%s",
    async (isOpen) => {
      event.registrations_open = isOpen;
      if (!isOpen) event.eventDeadline = new Date(Date.now() - 60_000);
      Members.findOne.mockReturnValue({
        populate: vi.fn().mockResolvedValue({ team }),
      });

      expect(await callController(isMember)).toEqual({
        status: 200,
        body: { isMember: true, teamName },
      });
      expect(await callController(getMyTeams)).toEqual({
        status: 200,
        body: [team],
      });
    }
  );

  it("preserves successful signup and join responses while registration is open", async () => {
    expect(await callController(createTeam)).toEqual({
      status: 201,
      body: {
        success: true,
        message: "Team Created Successfully",
        teamCode: expect.stringMatching(/^[A-Z0-9]{5}$/),
      },
    });
    Team.findOne.mockResolvedValue(team);
    const teammate = { ...user, _id: "local-teammate" };
    expect(
      await callController(joinTeam, { ...request, user: teammate })
    ).toEqual({
      status: 201,
      body: { success: true, message: "Joined Team Successfully" },
    });
    expect(Members.create).toHaveBeenNthCalledWith(1, {
      team: team._id,
      user: user._id,
      event: event._id,
    });
    expect(Members.create).toHaveBeenNthCalledWith(2, {
      team: team._id,
      user: teammate._id,
      event: event._id,
    });
  });

  it("preserves duplicate registration checks while registration is open", async () => {
    Members.findOne.mockResolvedValue({ team: team._id });
    expect(await callController(createTeam)).toEqual(
      failure(400, "Already Registered")
    );
    Team.findOne.mockResolvedValue(team);
    expect(await callController(joinTeam)).toEqual(
      failure(400, "Already Registered")
    );
    expect(Members.create).not.toHaveBeenCalled();
  });

  const closedWindows = [
    ["the flag is closed", false, 60_000, "Registration Closed"],
    ["the deadline is reached", true, 0, "Event Deadline Passed"],
    ["the deadline has passed", true, -60_000, "Event Deadline Passed"],
  ];

  function setRegistrationWindow(isOpen, offset) {
    const now = Date.now();
    event.registrations_open = isOpen;
    event.eventDeadline = new Date(now + offset);
    return vi.spyOn(Date, "now").mockReturnValue(now);
  }

  it.each(closedWindows)(
    "rejects team creation when %s",
    async (_reason, isOpen, offset, error) => {
      setRegistrationWindow(isOpen, offset);
      expect(await callController(createTeam)).toEqual(failure(400, error));
      expect(Team.create).not.toHaveBeenCalled();
      expect(Members.create).not.toHaveBeenCalled();
    }
  );

  it.each(closedWindows)(
    "rejects code-based joins when %s",
    async (_reason, isOpen, offset, error) => {
      setRegistrationWindow(isOpen, offset);
      Team.findOne.mockResolvedValue(team);
      expect(await callController(joinTeam)).toEqual(failure(400, error));
      expect(Members.create).not.toHaveBeenCalled();
    }
  );

  it("rejects creation when checking the new team code reaches the deadline", async () => {
    const clock = setRegistrationWindow(true, 60_000);
    Team.findOne.mockImplementation(async ({ teamCode }) => {
      if (teamCode) clock.mockReturnValue(event.eventDeadline.getTime());
      return null;
    });

    expect(await callController(createTeam)).toEqual(
      failure(400, "Event Deadline Passed")
    );
    expect(Team.create).not.toHaveBeenCalled();
    expect(Members.create).not.toHaveBeenCalled();
  });

  it("rejects a join when checking existing membership reaches the deadline", async () => {
    const clock = setRegistrationWindow(true, 60_000);
    Team.findOne.mockResolvedValue(team);
    Members.findOne.mockImplementation(async () => {
      clock.mockReturnValue(event.eventDeadline.getTime());
      return null;
    });

    expect(await callController(joinTeam)).toEqual(
      failure(400, "Event Deadline Passed")
    );
    expect(Members.create).not.toHaveBeenCalled();
  });
});
