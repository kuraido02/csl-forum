const API = "http://localhost:3000/api";

// One helper that every call goes through.
async function request(path, options = {}) {
  let res;
  try {
    res = await fetch(API + path, {
      credentials: "include", // send the login cookie every time
      ...options,
    });
  } catch {
    // fetch only throws when the server can't be reached at all
    throw { code: "NETWORK", message: "Cannot reach the server. Is it running?" };
  }

  if (res.status === 204) return null; // 204 = success with no body

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    // The backend always answers errors as { error: { code, message, fields? } }
    throw data?.error || { code: "SERVER_ERROR", message: "Something went wrong." };
  }
  return data;
}

// Sends a JSON body.
function postJson(path, body) {
  return request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

// Asks the server who is logged in. Returns the user, or null.
export async function getCurrentUser() {
  try {
    const data = await request("/auth/me");
    return data.user;
  } catch {
    return null; // 401 or server down: show the logged-out UI
  }
}

export async function login(identifier, password) {
  const data = await postJson("/auth/login", { identifier, password });
  return data.user;
}

export async function logout() {
  await request("/auth/logout", { method: "POST" });
}

export async function signup(fields) {
  const data = await postJson("/auth/register", fields);
  return data.user;
}

// Gets the 5 courses for the sign-up dropdown (no login needed).
export async function getCourses() {
  const data = await request("/courses");
  return data.items;
}

// Confirms the email using the token from the link in the email.
export async function verifyEmail(token) {
  await postJson("/auth/verify-email", { token });
}

// Asks for a new verification link. The server always answers the same message.
export async function resendVerification(email) {
  await postJson("/auth/resend-verification", { email });
}

// Sets a new password using the token from the reset-password email.
export async function resetPassword(token, newPassword) {
  await postJson("/auth/reset-password", { token, newPassword });
}

// Sends a school verification request (school ID number + optional note).
export async function submitVerificationRequest(schoolIdNumber, note) {
  const body = { schoolIdNumber };
  if (note) body.note = note; // the note is optional: leave it out when empty
  const data = await postJson("/verification-requests", body);
  return data.request; // { id, status: "pending", createdAt }
}

// Gets the latest request of the logged-in user, or null if never sent.
export async function getMyVerificationRequest() {
  const data = await request("/verification-requests/me");
  return data.request;
}

// Saves only the profile fields that changed (displayName, bio, courseId, schoolYear, yearLevel).
export async function updateProfile(changes) {
  const data = await request("/users/me", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(changes),
  });
  return data.user;
}

// Uploads a photo as a multipart form. Returns the new avatarUrl.
// No Content-Type header here: the browser adds it, with the boundary.
export async function uploadAvatar(file) {
  const formData = new FormData();
  formData.append("avatar", file); // the field name must be "avatar"
  const data = await request("/users/me/avatar", { method: "POST", body: formData });
  return data.avatarUrl;
}

// Removes the photo (the profile goes back to the default avatar).
export async function removeAvatar() {
  await request("/users/me/avatar", { method: "DELETE" });
}

// Changes the password of the logged-in user.
// Errors come back as fields.currentPassword or fields.newPassword.
export async function changePassword(currentPassword, newPassword) {
  await postJson("/auth/change-password", { currentPassword, newPassword });
}

// Deletes the account (soft delete). The password is sent in the body.
// On success the server answers 204 and clears the login cookie.
export async function deleteAccount(password) {
  await request("/users/me", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
}

// The one place that decides who is an admin. If the backend marks admins
// differently, only this line changes.
export function isAdmin(user) {
  return user?.role === "admin";
}

// Moderators (a department President or Vice President) and admins can moderate.
export function canModerate(user) {
  return isAdmin(user) || Boolean(user?.moderator);
}

// Admin: lists verification requests. status = "pending", "approved" or "rejected".
// Returns { items, page, pageSize, total }.
export async function getVerificationRequests(status = "pending", page = 1) {
  return request(`/admin/verification-requests?status=${status}&page=${page}`);
}

// Admin: approves or rejects one request. A rejection needs a reason.
export async function reviewVerificationRequest(id, status, rejectReason) {
  const body = { status };
  if (status === "rejected") body.rejectReason = rejectReason;
  const data = await request(`/admin/verification-requests/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return data.request;
}

export async function forgotPassword(email) {
  await postJson("/auth/forgot-password", { email });
}

// Turns a path from the server (like "/uploads/posts/31.png") into a full address.
// If the server address ever changes, this is the one place to fix.
export function fileUrl(path) {
  return path ? "http://localhost:3000" + path : null;
}

// Gets the organization tags (no login needed). Each has id, code, name, postCount.
export async function getOrganizations() {
  const data = await request("/organizations");
  return data.items;
}

// Gets approved posts. organization = a code like "BSCS", or "" for all.
// sort = "new" (newest published first) or "popular" (best score of the last 7 days).
// Returns { items, page, pageSize, total }. Needs a login.
export async function getPosts(organization = "", page = 1, sort = "new") {
  const params = new URLSearchParams({ page, sort });
  if (organization) params.set("organization", organization);
  return request("/posts?" + params.toString());
}

// Gets one post with its full body. Needs a login.
// The server answers 404 when the post is deleted or this user may not see it.
export async function getPost(id) {
  const data = await request(`/posts/${id}`);
  return data.post;
}

// Creates a post. It must be a multipart form (FormData), even with no pictures.
// No Content-Type header here: the browser adds it, with the boundary.
export async function createPost(fields, imageFiles = []) {
  const formData = new FormData();
  formData.append("title", fields.title);
  formData.append("organizationId", fields.organizationId);
  if (fields.body) formData.append("body", fields.body);
  if (fields.linkUrl) formData.append("linkUrl", fields.linkUrl);
  // The field is named "images", once for each file (up to 5).
  imageFiles.forEach((file) => formData.append("images", file));
  const data = await request("/posts", { method: "POST", body: formData });
  return data.post; // status is "pending"
}

// The logged-in user's own posts, newest first, including pending and rejected ones.
// status = "pending", "approved", "rejected", or "" for all.
export async function getMyPosts(status = "", page = 1) {
  const params = new URLSearchParams({ page });
  if (status) params.set("status", status);
  return request("/posts/mine?" + params.toString());
}

// Edits a post (author only). Send only what changed.
// changes = { title?, organizationId?, body?, linkUrl? }. An empty "" clears body or linkUrl.
// newFiles are ADDED to the saved pictures; removeImageIds are the ids of saved pictures to remove.
// The post goes back to "pending".
export async function updatePost(id, changes, newFiles = [], removeImageIds = []) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(changes)) {
    formData.append(key, value);
  }
  newFiles.forEach((file) => formData.append("images", file));
  if (removeImageIds.length > 0) {
    formData.append("removeImageIds", removeImageIds.join(",")); // like "41,42"
  }
  const data = await request(`/posts/${id}`, { method: "PATCH", body: formData });
  return data.post;
}

// Deletes your own post. The server answers 204 (no body).
export async function deletePost(id) {
  await request(`/posts/${id}`, { method: "DELETE" });
}

// Approved posts written by one user, newest first (the profile's Posts tab).
// Returns { items, page, pageSize, total }. Needs a login.
export async function getUserPosts(username, page = 1) {
  return request(`/users/${encodeURIComponent(username)}/posts?page=${page}`);
}

// The moderation queue. status = "pending", "approved" or "rejected".
// department (a code like "CS") only works for admins; moderators always get their own.
export async function getModerationPosts(status = "pending", page = 1, department = "") {
  const params = new URLSearchParams({ status, page });
  if (department) params.set("department", department);
  return request("/moderation/posts?" + params.toString());
}

// One post with its full body, department and review, for a post in your department.
export async function getModerationPost(id) {
  const data = await request(`/moderation/posts/${id}`);
  return data.post;
}

// Approves or rejects a pending post.
// options.organizationId = a corrected tag (leave out to keep it); options.note = optional text.
export async function reviewPost(id, decision, { organizationId, note } = {}) {
  const body = { decision };
  if (organizationId) body.organizationId = organizationId;
  if (note) body.note = note;
  const data = await request(`/moderation/posts/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return data.post;
}

// Admin: the five departments, each with its president and vicePresident (or null).
export async function getDepartments() {
  const data = await request("/admin/departments");
  return data.items;
}

// Admin: puts a person in an office. office = "president" or "vice_president".
// It replaces whoever held the office. Errors come back as fields.username.
export async function assignModerator(departmentId, office, username) {
  await request(`/admin/departments/${departmentId}/moderators/${office}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username }),
  });
}

// Admin: empties an office. The server answers 204.
export async function removeModerator(departmentId, office) {
  await request(`/admin/departments/${departmentId}/moderators/${office}`, {
    method: "DELETE",
  });
}

// The public profile of any user (no login needed). 404 if the user doesn't exist.
export async function getUser(username) {
  const data = await request(`/users/${encodeURIComponent(username)}`);
  return data.user;
}

// All comments of a post: { items (a flat list, oldest first), total, pinnedCommentId }.
export async function getComments(postId) {
  return request(`/posts/${postId}/comments`);
}

// Writes a comment. parentId makes it a reply. imageFile is one optional picture.
// Returns the new comment.
export async function addComment(postId, body, parentId, imageFile) {
  if (imageFile) {
    // A picture needs a multipart form. No Content-Type header: the browser adds it.
    const formData = new FormData();
    formData.append("body", body); // may be "" when the comment is only a picture
    if (parentId) formData.append("parentId", String(parentId)); // sent as text
    formData.append("image", imageFile); // one picture, the field is named "image"
    const data = await request(`/posts/${postId}/comments`, { method: "POST", body: formData });
    return data.comment;
  }

  // No picture: plain JSON, as before.
  const payload = { body };
  if (parentId) payload.parentId = parentId;
  const data = await postJson(`/posts/${postId}/comments`, payload);
  return data.comment;
}

// Changes the text of your own comment.
export async function updateComment(id, body) {
  const data = await request(`/comments/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body }),
  });
  return data.comment;
}

// Deletes your own comment (the server answers 204). Replies stay.
export async function deleteComment(id) {
  await request(`/comments/${id}`, { method: "DELETE" });
}

// The post's author pins one comment (it replaces the old pin).
export async function pinComment(postId, commentId) {
  await request(`/posts/${postId}/pinned-comment`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ commentId }),
  });
}

// The post's author removes the pin.
export async function unpinComment(postId) {
  await request(`/posts/${postId}/pinned-comment`, { method: "DELETE" });
}

// Gives a vote. kind = "posts" or "comments"; value = 1 (helpful) or -1 (not helpful).
// Returns { score, myVote }.
export async function setVote(kind, id, value) {
  return request(`/${kind}/${id}/vote`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value }),
  });
}

// Takes your vote back. Returns { score, myVote: null }.
export async function clearVote(kind, id) {
  return request(`/${kind}/${id}/vote`, { method: "DELETE" });
}

// The comments of one user (login needed). Only the owner, moderators of that
// user's department, and admins may open it; everyone else gets 403.
// Returns { items (each with post { id, title }), page, pageSize, total }.
export async function getUserComments(username, page = 1) {
  return request(`/users/${encodeURIComponent(username)}/comments?page=${page}`);
}

// A moderator or admin removes a comment under a post of their department.
// The reason is optional (up to 500 characters). The server answers 204.
export async function removeComment(id, reason) {
  const options = { method: "DELETE" };
  if (reason) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify({ reason });
  }
  await request(`/moderation/comments/${id}`, options);
}

// A small preview of approved posts for visitors (no login needed).
// Returns { items } with at most 10 posts. organization = a code like "BSCS", or "" for all.
export async function getPublicPosts(organization = "") {
  const query = organization ? "?organization=" + encodeURIComponent(organization) : "";
  return request("/public/posts" + query);
}

// One organization (code, name, postCount). 404 if the code is unknown.
export async function getOrganization(code) {
  const data = await request(`/organizations/${encodeURIComponent(code)}`);
  return data.organization;
}

// Searches approved posts (title and text). sort = "relevance" (title matches first) or "new".
// Returns { items (PostSummary), page, pageSize, total, q }. Needs a login.
export async function searchPosts(q, sort = "relevance", page = 1, organization = "") {
  const params = new URLSearchParams({ q, sort, page });
  if (organization) params.set("organization", organization);
  return request("/search/posts?" + params.toString());
}

// Searches people by username and display name. Returns { items, page, pageSize, total, q }.
export async function searchUsers(q, page = 1) {
  const params = new URLSearchParams({ q, page });
  return request("/search/users?" + params.toString());
}

// Searches the five organization tags. No paging. Returns { items, q }.
export async function searchOrganizations(q) {
  const params = new URLSearchParams({ q });
  return request("/search/organizations?" + params.toString());
}

// Saves or un-saves something, privately. kind = "posts" or "comments".
// saved = true saves it (school-verified accounts only); false removes the save.
// Returns { saved: true } or { saved: false }.
export async function setSaved(kind, id, saved) {
  return request(`/${kind}/${id}/save`, { method: saved ? "PUT" : "DELETE" });
}

// Your saved posts, newest saved first. Returns { items (each a PostSummary with savedAt), page, pageSize, total }.
export async function getSavedPosts(page = 1) {
  return request(`/saved/posts?page=${page}`);
}

// Your saved comments, newest saved first. Each item has savedAt and post { id, title }.
export async function getSavedComments(page = 1) {
  return request(`/saved/comments?page=${page}`);
}

// Reports a post or a comment. kind = "posts" or "comments".
// reason is one of: spam, harassment, inappropriate, misinformation, off_topic, other.
// details is optional (up to 500 characters), but "other" needs it.
// Returns { reported: true }.
export async function reportItem(kind, id, reason, details) {
  const body = { reason };
  if (details) body.details = details;
  return postJson(`/${kind}/${id}/report`, body);
}

// Moderator: the report queue. status = "open" (one row per reported item) or "closed".
// department only works for admins. Returns { items, page, pageSize, total }.
export async function getReports(status = "open", page = 1, department = "") {
  const params = new URLSearchParams({ status, page });
  if (department) params.set("department", department);
  return request("/moderation/reports?" + params.toString());
}

// Moderator: decides a report row. decision = "remove" or "dismiss".
// Removing a post needs a note (the author sees it). Returns { closed, decision }.
export async function decideReport(id, decision, note) {
  const body = { decision };
  if (note) body.note = note;
  return request(`/moderation/reports/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

// Blocks or unblocks a person. blocked = true blocks (PUT), false unblocks (DELETE).
// Returns { blocked: true } or { blocked: false }.
export async function setBlocked(username, blocked) {
  return request(`/users/${encodeURIComponent(username)}/block`, {
    method: blocked ? "PUT" : "DELETE",
  });
}

// The people you blocked, newest first. Returns { items, page, pageSize, total }.
// Each item: { id, username, displayName, avatarUrl, blockedAt }.
export async function getBlocks(page = 1) {
  return request(`/blocks?page=${page}`);
}